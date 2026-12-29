import {
  ConnectionState,
  createLocalAudioTrack,
  createLocalVideoTrack,
  DisconnectReason,
  LocalParticipant,
  LocalTrackPublication,
  MediaDeviceFailure,
  Participant,
  RemoteParticipant,
  RemoteTrackPublication,
  Room,
  RoomConnectOptions,
  RoomEvent,
  RoomOptions,
  Track,
  TrackPublication,
  VideoPresets,
} from 'livekit-client';
import {
  ensureLiveCallRoom,
  getLiveCallParticipants,
  getLiveCallToken,
  LiveKitParticipantDto,
  LiveKitTokenResponse,
} from './api';

const FORCE_RELAY_STORAGE_KEY = 'livekit_force_relay';

/**
 * Maximum payload guard for any LiveKit data-channel usage.
 * Live audio/video uses LiveKit media tracks and files use the ASP.NET file APIs.
 */
export const MAX_LIVEKIT_DATA_PAYLOAD_BYTES = 16 * 1024;

export const isLiveKitForceRelayEnabled = (): boolean => {
  try {
    return typeof window !== 'undefined' && window.localStorage?.getItem(FORCE_RELAY_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

export const setLiveKitForceRelayEnabled = (enabled: boolean): void => {
  try {
    if (typeof window === 'undefined') return;
    if (enabled) {
      window.localStorage.setItem(FORCE_RELAY_STORAGE_KEY, 'true');
    } else {
      window.localStorage.removeItem(FORCE_RELAY_STORAGE_KEY);
    }
    logLK('info', `Diagnostic iceTransportPolicy="relay" mode ${enabled ? 'ENABLED' : 'DISABLED'} for next call.`);
  } catch {
    // ignore storage errors
  }
};

/** Strips query strings/tokens from any URL before logging. */
const sanitizeUrlForLog = (rawUrl?: string): string => {
  if (!rawUrl) return '(empty)';
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return rawUrl.split('?')[0] || '(invalid-url)';
  }
};

const isLikelyDevTunnelUrl = (rawUrl: string): boolean => {
  const lower = rawUrl.toLowerCase();
  return (
    lower.includes('devtunnels.ms') ||
    lower.includes('ngrok') ||
    lower.includes('trycloudflare.com') ||
    lower.includes('loca.lt')
  );
};

/**
 * Always-on LiveKit console logger (active in both development and deployed builds).
 * NEVER pass JWTs, participant tokens, or API secrets into details.
 */
export const logLK = (
  level: 'info' | 'warn' | 'error',
  message: string,
  details?: Record<string, unknown>
) => {
  const prefix = `[LiveKit ${new Date().toISOString()}]`;
  const fn = level === 'info' ? console.log : console[level];
  if (details) {
    fn(prefix, message, details);
  } else {
    fn(prefix, message);
  }
};

const describeDisconnectReason = (reason?: DisconnectReason): string => {
  if (reason === undefined || reason === null) return 'UNKNOWN';
  return DisconnectReason[reason] ?? String(reason);
};

const summarizeLocalPub = (pub?: LocalTrackPublication | TrackPublication) => {
  if (!pub) return null;
  const mst = pub.track?.mediaStreamTrack;
  let settings: Record<string, unknown> | undefined;
  try {
    if (mst && typeof mst.getSettings === 'function') {
      const s = mst.getSettings();
      settings = {
        deviceId: s.deviceId ? 'present' : undefined,
        width: s.width,
        height: s.height,
        frameRate: s.frameRate,
        sampleRate: s.sampleRate,
        channelCount: s.channelCount,
      };
    }
  } catch {}
  return {
    trackSid: pub.trackSid,
    trackName: pub.trackName,
    kind: pub.kind,
    source: pub.source,
    isMuted: pub.isMuted,
    hasTrack: Boolean(pub.track),
    readyState: mst?.readyState ?? 'none',
    enabled: mst?.enabled,
    settings,
  };
};

export interface CallMediaPermissionsResult {
  audioGranted: boolean;
  videoGranted: boolean;
  audioError?: string;
  videoError?: string;
}

const describeMediaDeviceError = (err: unknown): string => {
  const failure = MediaDeviceFailure.getFailure(err as any);
  if (failure) {
    switch (failure) {
      case MediaDeviceFailure.PermissionDenied:
        return 'Permission denied';
      case MediaDeviceFailure.NotFound:
        return 'Device not found';
      case MediaDeviceFailure.DeviceInUse:
        return 'Device already in use';
      default:
        return String(failure);
    }
  }
  const name = (err as any)?.name;
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'Permission denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'Device not found';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'Device unavailable or disconnected';
  return (err as any)?.message || String(err || 'Unknown media error');
};

/**
 * Checks/requests microphone and optional camera permissions via a single getUserMedia call.
 * Probe tracks are stopped immediately so LiveKit can acquire devices without contention.
 */
export const requestCallMediaPermissions = async (
  includeVideo = true
): Promise<CallMediaPermissionsResult> => {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      audioGranted: false,
      videoGranted: false,
      audioError: 'Media devices API unavailable',
      videoError: includeVideo ? 'Media devices API unavailable' : undefined,
    };
  }
  try {
    if (navigator.permissions?.query) {
      const micPerm = await navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .catch(() => null);
      const camPerm = includeVideo
        ? await navigator.permissions
            .query({ name: 'camera' as PermissionName })
            .catch(() => null)
        : null;
      if (micPerm?.state === 'granted' && (!includeVideo || camPerm?.state === 'granted')) {
        logLK('info', 'Media permissions already granted; skipping redundant probe stream', {
          audioGranted: true,
          videoGranted: includeVideo,
        });
        return { audioGranted: true, videoGranted: includeVideo };
      }
    }
  } catch {
    // Ignore unsupported permissions query APIs and fall back to getUserMedia probe
  }
  logLK('info', 'Requesting call media permissions', { includeAudio: true, includeVideo });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: includeVideo ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' } : false,
    });
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {}
    });
    logLK('info', 'Media permissions granted', { audioGranted: true, videoGranted: includeVideo });
    return { audioGranted: true, videoGranted: includeVideo };
  } catch (err) {
    const firstErrMsg = describeMediaDeviceError(err);
    if (!includeVideo) {
      logLK('warn', 'Microphone permission check failed', { reason: firstErrMsg });
      return { audioGranted: false, videoGranted: false, audioError: firstErrMsg };
    }
    logLK('warn', 'Camera+Microphone permission check failed, retrying audio-only', {
      reason: firstErrMsg,
    });
    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      audioStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      logLK('info', 'Audio-only permission granted after camera fallback', {
        audioGranted: true,
        videoGranted: false,
      });
      return { audioGranted: true, videoGranted: false, videoError: firstErrMsg };
    } catch (audioErr) {
      const audioErrMsg = describeMediaDeviceError(audioErr);
      logLK('warn', 'Microphone permission check failed', { reason: audioErrMsg });
      return {
        audioGranted: false,
        videoGranted: false,
        audioError: audioErrMsg,
        videoError: firstErrMsg,
      };
    }
  }
};

export interface MappedLiveKitParticipant {
  personId: number;
  identity: string;
  name: string;
  isLocal: boolean;
  isMuted: boolean;
  isCameraEnabled: boolean;
  isSharing: boolean;
  hasSubscribedAudio: boolean;
  hasSubscribedVideo: boolean;
  videoTrack: Track | null;
  audioTrack: Track | null;
  stream: MediaStream | null;
}

/**
 * Extracts a numeric person ID from a LiveKit participant identity string
 * (supports "12", "person-12", "user_12", "hansson:12", etc.).
 */
export const parseIdentityToPersonId = (identity?: string | null): number | null => {
  if (!identity) return null;
  const trimmed = String(identity).trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  const match = trimmed.match(/(\d+)(?!.*\d)/);
  if (match) {
    const n = Number(match[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
};

/**
 * Extracts a numeric person ID from LiveKit participant metadata JSON if present.
 */
export const parsePersonIdFromMetadata = (metadata?: string | null): number | null => {
  if (!metadata) return null;
  const trimmed = String(metadata).trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const raw =
      parsed?.personId ??
      parsed?.PersonId ??
      parsed?.userId ??
      parsed?.UserId ??
      parsed?.id ??
      parsed?.Id;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
};

/**
 * Generates a stable positive fallback numeric key when a LiveKit identity
 * contains no digits, preventing collisions in remoteStreams maps.
 */
export const getStablePersonIdForIdentity = (
  identity: string,
  fallbackBase = 900000
): number => {
  const parsed = parseIdentityToPersonId(identity);
  if (parsed) return parsed;
  let hash = 0;
  for (let i = 0; i < identity.length; i++) {
    hash = (hash * 31 + identity.charCodeAt(i)) | 0;
  }
  return fallbackBase + (Math.abs(hash) % 99000);
};

/**
 * Selects the single active video track (prioritizing ScreenShare over Camera)
 * and the single active audio track for a participant.
 */
export const selectParticipantPrimaryTracks = (
  participant: Participant
): { videoTrack: Track | null; audioTrack: Track | null } => {
  let screenVideoTrack: Track | null = null;
  let cameraVideoTrack: Track | null = null;
  let fallbackVideoTrack: Track | null = null;
  let micAudioTrack: Track | null = null;
  let fallbackAudioTrack: Track | null = null;

  participant.trackPublications.forEach((pub) => {
    const track = pub.track;
    const isRemote = pub instanceof RemoteTrackPublication;
    const isSubscribed = isRemote ? pub.isSubscribed : true;
    const mst = track?.mediaStreamTrack;
    if (!track || !isSubscribed || mst?.readyState === 'ended') return;

    if (track.kind === Track.Kind.Video) {
      if (pub.isMuted) return;
      if (pub.source === Track.Source.ScreenShare) {
        if (!screenVideoTrack) screenVideoTrack = track;
      } else if (pub.source === Track.Source.Camera) {
        if (!cameraVideoTrack) cameraVideoTrack = track;
      } else if (!fallbackVideoTrack) {
        fallbackVideoTrack = track;
      }
    } else if (track.kind === Track.Kind.Audio) {
      if (pub.source === Track.Source.Microphone) {
        if (!micAudioTrack) micAudioTrack = track;
      } else if (!fallbackAudioTrack) {
        fallbackAudioTrack = track;
      }
    }
  });

  return {
    videoTrack: screenVideoTrack ?? cameraVideoTrack ?? fallbackVideoTrack,
    audioTrack: micAudioTrack ?? fallbackAudioTrack,
  };
};

/**
 * Builds a single streamlined MediaStream containing at most one video track
 * and one audio track for a LiveKit participant.
 */
export const buildStreamFromParticipant = (participant: Participant): MediaStream | null => {
  const { videoTrack, audioTrack } = selectParticipantPrimaryTracks(participant);
  const orderedTracks: MediaStreamTrack[] = [];
  if (videoTrack?.mediaStreamTrack && videoTrack.mediaStreamTrack.readyState !== 'ended') {
    orderedTracks.push(videoTrack.mediaStreamTrack);
  }
  if (
    audioTrack?.mediaStreamTrack &&
    audioTrack.mediaStreamTrack.readyState !== 'ended' &&
    audioTrack.mediaStreamTrack.id !== videoTrack?.mediaStreamTrack?.id
  ) {
    orderedTracks.push(audioTrack.mediaStreamTrack);
  }
  if (orderedTracks.length === 0) return null;
  return new MediaStream(orderedTracks);
};

export const getParticipantMediaState = (participant: Participant) => {
  let hasAudioPub = false;
  let hasSubscribedAudio = false;
  let isAudioMuted = true;
  let hasCamPub = false;
  let hasSubscribedVideo = false;
  let isCamMuted = true;
  let isSharing = false;

  participant.trackPublications.forEach((pub) => {
    const isRemote = pub instanceof RemoteTrackPublication;
    const isReady = isRemote ? pub.isSubscribed && Boolean(pub.track) : Boolean(pub.track);
    if (pub.source === Track.Source.Microphone || pub.kind === Track.Kind.Audio) {
      if (pub.source === Track.Source.Microphone || !hasAudioPub) {
        hasAudioPub = true;
        isAudioMuted = pub.isMuted;
      }
      if (isReady) hasSubscribedAudio = true;
    } else if (pub.source === Track.Source.ScreenShare) {
      if (!pub.isMuted && isReady) {
        isSharing = true;
        hasSubscribedVideo = true;
      }
    } else if (pub.source === Track.Source.Camera || pub.kind === Track.Kind.Video) {
      hasCamPub = true;
      isCamMuted = pub.isMuted;
      if (isReady) hasSubscribedVideo = true;
    }
  });

  return {
    isMuted: hasAudioPub ? isAudioMuted : !participant.isMicrophoneEnabled,
    isCameraEnabled: hasCamPub ? !isCamMuted : participant.isCameraEnabled,
    isSharing: isSharing || participant.isScreenShareEnabled,
    hasSubscribedAudio,
    hasSubscribedVideo,
  };
};

export const mapLiveKitParticipant = (
  participant: Participant,
  isLocal: boolean,
  nameMap?: Record<string, string>,
  resolvedPersonId?: number
): MappedLiveKitParticipant => {
  const mediaState = getParticipantMediaState(participant);
  const { videoTrack, audioTrack } = selectParticipantPrimaryTracks(participant);
  const personId = resolvedPersonId || getStablePersonIdForIdentity(participant.identity);
  return {
    personId,
    identity: participant.identity,
    name:
      participant.name ||
      nameMap?.[participant.identity] ||
      `User ${personId}`,
    isLocal,
    isMuted: mediaState.isMuted,
    isCameraEnabled: mediaState.isCameraEnabled,
    isSharing: mediaState.isSharing,
    hasSubscribedAudio: mediaState.hasSubscribedAudio,
    hasSubscribedVideo: mediaState.hasSubscribedVideo,
    videoTrack,
    audioTrack,
    stream: buildStreamFromParticipant(participant),
  };
};

export interface LocalTrackPublishVerification {
  micPublished: boolean;
  micMuted: boolean;
  micTrackSid?: string;
  micError?: string;
  camPublished: boolean;
  camMuted: boolean;
  camTrackSid?: string;
  camError?: string;
}

const localTrackSyncLocks = new WeakMap<Room, Promise<LocalTrackPublishVerification>>();

const deduplicateLocalSourcePublications = async (
  room: Room,
  source: Track.Source,
  contextLabel: string
): Promise<LocalTrackPublication | undefined> => {
  const matches: LocalTrackPublication[] = [];
  room.localParticipant.trackPublications.forEach((pub) => {
    if (pub.source === source && pub instanceof LocalTrackPublication) {
      matches.push(pub);
    }
  });
  if (matches.length <= 1) return matches[0];

  const primary =
    matches.find((p) => p.track?.mediaStreamTrack?.readyState === 'live' && !p.isMuted) ||
    matches.find((p) => p.track?.mediaStreamTrack?.readyState === 'live') ||
    matches[0];

  for (const pub of matches) {
    if (pub !== primary && pub.track) {
      logLK('warn', `Removing duplicate local ${source} publication (${contextLabel})`, {
        trackSid: pub.trackSid,
      });
      await room.localParticipant.unpublishTrack(pub.track, true).catch(() => {});
    }
  }
  return primary;
};

const runEnsureLiveKitLocalTracks = async (
  room: Room,
  desired: { enableMic: boolean; enableVideo: boolean },
  contextLabel = 'join'
): Promise<LocalTrackPublishVerification> => {
  const result: LocalTrackPublishVerification = {
    micPublished: false,
    micMuted: true,
    camPublished: false,
    camMuted: true,
  };

  if (room.state !== ConnectionState.Connected) {
    logLK('warn', `Skipping local track publish (${contextLabel}): room state is ${room.state}`);
    return result;
  }

  logLK('info', `Publishing/syncing single local tracks (${contextLabel})`, {
    roomName: room.name,
    localIdentity: room.localParticipant.identity,
    desiredMic: desired.enableMic,
    desiredVideo: desired.enableVideo,
  });

  // Clean up any pre-existing duplicate publications of Microphone / Camera first
  let micPub = await deduplicateLocalSourcePublications(room, Track.Source.Microphone, contextLabel);
  let camPubExisting = await deduplicateLocalSourcePublications(room, Track.Source.Camera, contextLabel);

  // Microphone publish / mute / unmute (strictly single Microphone publication)
  const currentMicAlive = Boolean(micPub?.track && micPub.track.mediaStreamTrack?.readyState === 'live');
  if (desired.enableMic) {
    if (currentMicAlive && micPub) {
      if (micPub.isMuted) {
        try {
          await micPub.unmute();
          logLK('info', `Microphone publication unmuted (${contextLabel})`);
        } catch (unmuteErr) {
          result.micError = describeMediaDeviceError(unmuteErr);
          logLK('warn', `Microphone unmute failed (${contextLabel})`, { reason: result.micError });
        }
      }
    } else {
      try {
        if (micPub?.track) {
          await room.localParticipant.unpublishTrack(micPub.track, true).catch(() => {});
        }
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch (micErr) {
        result.micError = describeMediaDeviceError(micErr);
        logLK('warn', `setMicrophoneEnabled(true) failed (${contextLabel})`, {
          reason: result.micError,
        });
      }

      micPub = await deduplicateLocalSourcePublications(room, Track.Source.Microphone, contextLabel);
      const micAliveAfterToggle = Boolean(
        micPub?.track && micPub.track.mediaStreamTrack?.readyState === 'live'
      );
      if (micAliveAfterToggle && micPub?.isMuted) {
        await micPub.unmute().catch(() => {});
      } else if (!micAliveAfterToggle) {
        try {
          if (micPub?.track) {
            await room.localParticipant.unpublishTrack(micPub.track, true).catch(() => {});
          }
          logLK('info', `Explicitly creating and publishing single microphone track (${contextLabel})`);
          const audioTrack = await createLocalAudioTrack({
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          });
          micPub = await room.localParticipant.publishTrack(audioTrack, {
            source: Track.Source.Microphone,
            red: false,
          });
          result.micError = undefined;
        } catch (pubErr) {
          result.micError = describeMediaDeviceError(pubErr);
          logLK('error', `Explicit microphone publishTrack failed (${contextLabel})`, {
            reason: result.micError,
          });
        }
      }
    }
  } else if (micPub && !micPub.isMuted) {
    try {
      await micPub.mute();
      logLK('info', `Microphone publication muted (${contextLabel})`);
    } catch (muteErr) {
      logLK('warn', `Explicit microphone mute failed (${contextLabel})`, {
        reason: describeMediaDeviceError(muteErr),
      });
    }
  }

  // Camera publish / unmute / disable (strictly single Camera publication)
  const currentCamAlive = Boolean(
    camPubExisting?.track && camPubExisting.track.mediaStreamTrack?.readyState === 'live'
  );
  if (desired.enableVideo) {
    if (currentCamAlive && camPubExisting) {
      if (camPubExisting.isMuted) {
        try {
          await camPubExisting.unmute();
          logLK('info', `Camera publication unmuted (${contextLabel})`);
        } catch (unmuteErr) {
          result.camError = describeMediaDeviceError(unmuteErr);
          logLK('warn', `Camera unmute failed (${contextLabel})`, { reason: result.camError });
        }
      }
    } else {
      try {
        if (camPubExisting?.track) {
          await room.localParticipant.unpublishTrack(camPubExisting.track, true).catch(() => {});
        }
        await room.localParticipant.setCameraEnabled(true);
      } catch (camErr) {
        result.camError = describeMediaDeviceError(camErr);
        logLK('warn', `setCameraEnabled(true) failed (${contextLabel}); checking explicit publish`, {
          reason: result.camError,
        });
      }

      let camPubCheck = await deduplicateLocalSourcePublications(room, Track.Source.Camera, contextLabel);
      const camAliveAfterToggle = Boolean(
        camPubCheck?.track && camPubCheck.track.mediaStreamTrack?.readyState === 'live'
      );
      if (camAliveAfterToggle && camPubCheck?.isMuted) {
        await camPubCheck.unmute().catch(() => {});
        result.camError = undefined;
      } else if (!camAliveAfterToggle) {
        try {
          if (camPubCheck?.track) {
            await room.localParticipant.unpublishTrack(camPubCheck.track, true).catch(() => {});
          }
          logLK('info', `Explicitly creating and publishing single camera track (${contextLabel})`);
          const videoTrack = await createLocalVideoTrack({
            facingMode: 'user',
            resolution: VideoPresets.h720.resolution,
          });
          camPubCheck = await room.localParticipant.publishTrack(videoTrack, {
            source: Track.Source.Camera,
            simulcast: false,
            backupCodec: false,
          });
          result.camError = undefined;
        } catch (pubErr) {
          result.camError = describeMediaDeviceError(pubErr);
          logLK('error', `Explicit camera publishTrack failed (${contextLabel})`, {
            reason: result.camError,
          });
        }
      }
    }
  } else {
    try {
      const camPubsToStop: LocalTrackPublication[] = [];
      room.localParticipant.trackPublications.forEach((pub) => {
        if (pub.source === Track.Source.Camera && pub instanceof LocalTrackPublication) {
          camPubsToStop.push(pub);
        }
      });
      if (room.localParticipant.isCameraEnabled || camPubsToStop.length > 0) {
        await room.localParticipant.setCameraEnabled(false).catch(() => {});
        for (const pub of camPubsToStop) {
          if (pub.track) {
            await room.localParticipant.unpublishTrack(pub.track, true).catch(() => {});
          }
        }
        logLK('info', `Camera disabled/unpublished (${contextLabel})`);
      }
    } catch (camErr) {
      result.camError = describeMediaDeviceError(camErr);
      logLK('warn', `Camera disable error (${contextLabel})`, { reason: result.camError });
    }
  }

  micPub = await deduplicateLocalSourcePublications(room, Track.Source.Microphone, contextLabel);
  const camPub = await deduplicateLocalSourcePublications(room, Track.Source.Camera, contextLabel);

  result.micPublished = Boolean(micPub?.track && micPub.track.mediaStreamTrack?.readyState === 'live');
  result.micMuted = micPub ? micPub.isMuted : !desired.enableMic;
  result.micTrackSid = micPub?.trackSid;
  result.camPublished = Boolean(camPub?.track && camPub.track.mediaStreamTrack?.readyState === 'live');
  result.camMuted = camPub ? camPub.isMuted : true;
  result.camTrackSid = camPub?.trackSid;

  logLK('info', `Local track publication verification (${contextLabel})`, {
    roomName: room.name,
    localIdentity: room.localParticipant.identity,
    desiredMic: desired.enableMic,
    micPublished: result.micPublished,
    micMuted: result.micMuted,
    micTrackSid: result.micTrackSid,
    micError: result.micError,
    desiredVideo: desired.enableVideo,
    camPublished: result.camPublished,
    camMuted: result.camMuted,
    camTrackSid: result.camTrackSid,
    camError: result.camError,
    micDetail: summarizeLocalPub(micPub),
    camDetail: summarizeLocalPub(camPub),
  });

  return result;
};

/**
 * Publishes or updates local microphone and camera tracks exclusively through LiveKit.
 * Serialized per Room so overlapping callers never create duplicate tracks.
 */
export const ensureLiveKitLocalTracks = (
  room: Room,
  desired: { enableMic: boolean; enableVideo: boolean },
  contextLabel = 'join'
): Promise<LocalTrackPublishVerification> => {
  const previous = localTrackSyncLocks.get(room) ?? Promise.resolve(undefined as any);
  const next = previous
    .catch(() => undefined)
    .then(() => runEnsureLiveKitLocalTracks(room, desired, contextLabel));
  localTrackSyncLocks.set(room, next);
  return next;
};

/**
 * Switches/rotates the active LiveKit local camera between front ('user') and rear ('environment').
 * Uses restartTrack for seamless switching when available, falling back to republishing a fresh track.
 */
export const switchLiveKitCamera = async (
  room: Room,
  targetFacingMode: 'user' | 'environment'
): Promise<{ success: boolean; facingMode: 'user' | 'environment'; error?: string }> => {
  try {
    const camPub = await deduplicateLocalSourcePublications(room, Track.Source.Camera, 'switch-camera');
    const existingTrack = camPub?.track as any;

    if (existingTrack && typeof existingTrack.restartTrack === 'function') {
      try {
        await existingTrack.restartTrack({
          facingMode: { exact: targetFacingMode },
          resolution: VideoPresets.h720.resolution,
        });
        logLK('info', 'Camera switched via restartTrack (exact)', { targetFacingMode });
        return { success: true, facingMode: targetFacingMode };
      } catch {
        try {
          await existingTrack.restartTrack({
            facingMode: targetFacingMode,
            resolution: VideoPresets.h720.resolution,
          });
          logLK('info', 'Camera switched via restartTrack (ideal)', { targetFacingMode });
          return { success: true, facingMode: targetFacingMode };
        } catch (restartErr) {
          logLK('warn', 'restartTrack failed, falling back to videoinput enumeration', {
            error: describeMediaDeviceError(restartErr),
          });
        }
      }
    }

    // Fallback: pick another videoinput device if multiple exist (works well on desktop & mobile browsers)
    let nextDeviceId: string | undefined;
    if (navigator.mediaDevices?.enumerateDevices) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      if (videoInputs.length > 1) {
        const currentDeviceId = existingTrack?.mediaStreamTrack?.getSettings?.()?.deviceId;
        const labelHint = targetFacingMode === 'environment' ? /back|rear|environment/i : /front|user|face/i;
        const hinted = videoInputs.find((d) => d.deviceId !== currentDeviceId && labelHint.test(d.label));
        const other = hinted || videoInputs.find((d) => d.deviceId !== currentDeviceId);
        nextDeviceId = other?.deviceId;
      }
    }

    if (existingTrack && typeof existingTrack.restartTrack === 'function' && nextDeviceId) {
      await existingTrack.restartTrack({
        deviceId: nextDeviceId,
        resolution: VideoPresets.h720.resolution,
      });
      logLK('info', 'Camera switched via restartTrack (deviceId)', { targetFacingMode, nextDeviceId });
      return { success: true, facingMode: targetFacingMode };
    }

    // Last fallback: unpublish old camera track and publish a new one with the requested facingMode/deviceId
    if (camPub?.track) {
      await room.localParticipant.unpublishTrack(camPub.track, true).catch(() => {});
    }
    const newTrack = await createLocalVideoTrack({
      ...(nextDeviceId ? { deviceId: nextDeviceId } : { facingMode: targetFacingMode }),
      resolution: VideoPresets.h720.resolution,
    });
    await room.localParticipant.publishTrack(newTrack, {
      source: Track.Source.Camera,
      simulcast: false,
      backupCodec: false,
    });
    logLK('info', 'Camera switched via fresh publishTrack', { targetFacingMode, nextDeviceId });
    return { success: true, facingMode: targetFacingMode };
  } catch (err) {
    const msg = describeMediaDeviceError(err);
    logLK('warn', 'Failed to switch camera', { targetFacingMode, error: msg });
    return { success: false, facingMode: targetFacingMode, error: msg };
  }
};

/**
 * Safely sends a small data packet through LiveKit while validating size and logging metadata.
 * Never use this for audio, video, images, files, or large Base64 payloads.
 */
export const sendLiveKitData = async (
  room: Room | null | undefined,
  payload: Uint8Array | string | Record<string, unknown>,
  options: { reliable?: boolean; topic?: string; destinationIdentities?: string[] } = {}
): Promise<boolean> => {
  if (!room || room.state !== ConnectionState.Connected) {
    logLK('warn', 'Cannot send LiveKit data: room not connected', {
      state: room?.state ?? 'none',
      topic: options.topic,
    });
    return false;
  }

  let bytes: Uint8Array;
  if (payload instanceof Uint8Array) {
    bytes = payload;
  } else if (typeof payload === 'string') {
    bytes = new TextEncoder().encode(payload);
  } else {
    bytes = new TextEncoder().encode(JSON.stringify(payload));
  }

  if (bytes.byteLength > MAX_LIVEKIT_DATA_PAYLOAD_BYTES) {
    logLK('error', 'Blocked oversized LiveKit data-channel payload', {
      roomName: room.name,
      topic: options.topic,
      byteLength: bytes.byteLength,
      maxAllowedBytes: MAX_LIVEKIT_DATA_PAYLOAD_BYTES,
    });
    return false;
  }

  try {
    logLK('info', 'Sending LiveKit data packet', {
      roomName: room.name,
      fromIdentity: room.localParticipant.identity,
      topic: options.topic,
      reliable: options.reliable ?? true,
      byteLength: bytes.byteLength,
      destinationIdentities: options.destinationIdentities,
    });
    await room.localParticipant.publishData(new Uint8Array(bytes), {
      reliable: options.reliable ?? true,
      topic: options.topic,
      destinationIdentities: options.destinationIdentities,
    });
    logLK('info', 'LiveKit data packet sent', {
      roomName: room.name,
      topic: options.topic,
      byteLength: bytes.byteLength,
    });
    return true;
  } catch (err) {
    logLK('error', 'Failed to send LiveKit data packet', {
      roomName: room.name,
      topic: options.topic,
      byteLength: bytes.byteLength,
      error: (err as any)?.message || String(err),
    });
    return false;
  }
};

/**
 * Attempts to unlock browser audio playback inside a user gesture handler.
 */
export const tryStartRoomAudio = async (room: Room | null | undefined): Promise<boolean> => {
  if (!room) return false;
  try {
    await room.startAudio();
    const allowed = room.canPlaybackAudio;
    logLK('info', 'room.startAudio() completed', {
      roomName: room.name,
      canPlaybackAudio: allowed,
    });
    return allowed;
  } catch (err) {
    logLK('warn', 'room.startAudio() blocked or failed', {
      roomName: room.name,
      reason: (err as any)?.message || String(err),
    });
    return false;
  }
};

/**
 * Tracks ICE connection state, candidates, PeerConnection state, and DataChannel
 * open/close/error/message events on LiveKit's internal WebRTC PeerConnections.
 * Does NOT mutate or destroy a healthy LiveKit media connection.
 */
const attachEngineDiagnostics = (room: Room, roomName: string): (() => void) => {
  const cleanups: Array<() => void> = [];
  const attachedPcs = new WeakSet<RTCPeerConnection>();

  const attachPcListeners = (label: string, pc: RTCPeerConnection | undefined | null) => {
    if (!pc || typeof pc.addEventListener !== 'function' || attachedPcs.has(pc)) return;
    attachedPcs.add(pc);

    logLK('info', `Attached WebRTC diagnostics to LiveKit ${label} PeerConnection`, {
      roomName,
      iceConnectionState: pc.iceConnectionState,
      connectionState: pc.connectionState,
      signalingState: pc.signalingState,
      iceGatheringState: pc.iceGatheringState,
    });

    const onIceState = () => {
      logLK('info', `LiveKit WebRTC ICE state (${label})`, {
        roomName,
        iceConnectionState: pc.iceConnectionState,
        iceGatheringState: pc.iceGatheringState,
        connectionState: pc.connectionState,
        signalingState: pc.signalingState,
      });
    };

    const onIceGatheringState = () => {
      logLK('info', `LiveKit WebRTC ICE gathering state (${label})`, {
        roomName,
        iceGatheringState: pc.iceGatheringState,
      });
    };

    const onSignalingState = () => {
      logLK('info', `LiveKit WebRTC signaling state (${label})`, {
        roomName,
        signalingState: pc.signalingState,
      });
    };

    const onConnState = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        logLK('warn', `LiveKit WebRTC PeerConnection warning (${label})`, {
          roomName,
          connectionState: pc.connectionState,
          iceConnectionState: pc.iceConnectionState,
        });
      } else {
        logLK('info', `LiveKit WebRTC PeerConnection state (${label})`, {
          roomName,
          connectionState: pc.connectionState,
        });
      }
    };

    const onIceCandidate = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) {
        logLK('info', `LiveKit WebRTC ICE candidate gathering complete (${label})`, { roomName });
        return;
      }
      logLK('info', `LiveKit WebRTC ICE candidate (${label})`, {
        roomName,
        type: ev.candidate.type,
        protocol: ev.candidate.protocol,
        sdpMid: ev.candidate.sdpMid,
        component: ev.candidate.component,
      });
    };

    const onDataChannel = (ev: RTCDataChannelEvent) => {
      const dc = ev?.channel;
      if (!dc) return;
      logLK('info', `LiveKit DataChannel created (${label})`, {
        roomName,
        label: dc.label,
        id: dc.id,
        ordered: dc.ordered,
        readyState: dc.readyState,
      });
      const onDcOpen = () => {
        logLK('info', `LiveKit DataChannel opened (${label}: "${dc.label}")`, {
          roomName,
          readyState: dc.readyState,
        });
      };
      const onDcMessage = (msgEv: MessageEvent) => {
        const size =
          typeof msgEv.data === 'string'
            ? msgEv.data.length
            : msgEv.data?.byteLength ?? msgEv.data?.size ?? 0;
        logLK('info', `LiveKit DataChannel message received (${label}: "${dc.label}")`, {
          roomName,
          byteLength: size,
        });
      };
      const onDcError = (errEv: Event) => {
        logLK('error', `LiveKit DataChannel error on "${dc.label}" (${label}, non-fatal to media tracks)`, {
          roomName,
          readyState: dc.readyState,
          error: (errEv as any)?.error?.message || (errEv as any)?.error?.name || String(errEv),
          errorDetail: (errEv as any)?.error?.errorDetail,
        });
      };
      const onDcClose = () => {
        if (room.state !== ConnectionState.Disconnected) {
          logLK('warn', `LiveKit DataChannel "${dc.label}" closed (${label}) while room state=${room.state}`, {
            roomName,
            readyState: dc.readyState,
          });
        } else {
          logLK('info', `LiveKit DataChannel "${dc.label}" closed cleanly (${label})`, { roomName });
        }
      };
      dc.addEventListener('open', onDcOpen);
      dc.addEventListener('message', onDcMessage);
      dc.addEventListener('error', onDcError);
      dc.addEventListener('close', onDcClose);
      cleanups.push(() => {
        dc.removeEventListener('open', onDcOpen);
        dc.removeEventListener('message', onDcMessage);
        dc.removeEventListener('error', onDcError);
        dc.removeEventListener('close', onDcClose);
      });
    };

    pc.addEventListener('iceconnectionstatechange', onIceState);
    pc.addEventListener('icegatheringstatechange', onIceGatheringState);
    pc.addEventListener('signalingstatechange', onSignalingState);
    pc.addEventListener('connectionstatechange', onConnState);
    pc.addEventListener('icecandidate', onIceCandidate);
    pc.addEventListener('datachannel', onDataChannel);
    cleanups.push(() => {
      pc.removeEventListener('iceconnectionstatechange', onIceState);
      pc.removeEventListener('icegatheringstatechange', onIceGatheringState);
      pc.removeEventListener('signalingstatechange', onSignalingState);
      pc.removeEventListener('connectionstatechange', onConnState);
      pc.removeEventListener('icecandidate', onIceCandidate);
      pc.removeEventListener('datachannel', onDataChannel);
    });
  };

  const inspectPcManager = () => {
    try {
      const pcManager = (room as any).engine?.pcManager;
      if (pcManager) {
        attachPcListeners('publisher', pcManager.publisher?.pc);
        attachPcListeners('subscriber', pcManager.subscriber?.pc);
      }
    } catch {
      // ignore optional internal diagnostics failures
    }
  };

  inspectPcManager();
  // Also re-check when signal/room connects in case PeerConnections are initialized asynchronously
  room.on(RoomEvent.SignalConnected, inspectPcManager);
  room.on(RoomEvent.Connected, inspectPcManager);
  room.on(RoomEvent.Reconnected, inspectPcManager);
  cleanups.push(() => {
    room.off(RoomEvent.SignalConnected, inspectPcManager);
    room.off(RoomEvent.Connected, inspectPcManager);
    room.off(RoomEvent.Reconnected, inspectPcManager);
  });

  return () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      try {
        fn?.();
      } catch {}
    }
  };
};

const roomDiagnosticCleanups = new WeakMap<Room, () => void>();

/**
 * Performs the ordered LiveKit teardown:
 * 1. Stop local microphone, camera, and screen-share tracks
 * 2. Detach remote media tracks
 * 3. Remove LiveKit & diagnostic event listeners
 * 4. Disconnect the room
 * 5. Release media resources
 */
export const disconnectLiveKitRoom = async (room: Room | null | undefined): Promise<void> => {
  if (!room) return;
  const roomName = room.name;
  logLK('info', 'Starting ordered LiveKit cleanup', { roomName, state: room.state });

  // 1. Stop local tracks
  try {
    room.localParticipant.trackPublications.forEach((pub) => {
      try {
        pub.track?.stop();
        pub.track?.mediaStreamTrack?.stop();
      } catch {}
    });
  } catch (err) {
    logLK('warn', 'Error stopping local tracks during cleanup', { roomName, error: String(err) });
  }

  // 2. Detach remote media tracks
  try {
    room.remoteParticipants.forEach((remote) => {
      remote.trackPublications.forEach((pub) => {
        try {
          if (pub.track) {
            const detached = pub.track.detach();
            detached.forEach((el) => {
              try {
                if ('pause' in el && typeof el.pause === 'function') el.pause();
                el.srcObject = null;
              } catch {}
            });
          }
        } catch {}
      });
    });
  } catch (err) {
    logLK('warn', 'Error detaching remote tracks during cleanup', { roomName, error: String(err) });
  }

  // 3. Remove event listeners
  try {
    const diagCleanup = roomDiagnosticCleanups.get(room);
    if (diagCleanup) {
      diagCleanup();
      roomDiagnosticCleanups.delete(room);
    }
    room.removeAllListeners();
  } catch {}

  // 4. Disconnect the room
  try {
    if (room.state !== ConnectionState.Disconnected) {
      logLK('info', 'Disconnecting LiveKit room', { roomName, state: room.state });
      await room.disconnect(true);
      logLK('info', 'LiveKit room disconnected cleanly', { roomName });
    }
  } catch (err) {
    logLK('warn', 'Error during room.disconnect()', { roomName, error: String(err) });
  }
};

export interface ConnectLiveKitCallbacks {
  onLocalStreamChanged?: (stream: MediaStream | null, tracks?: { videoTrack: Track | null; audioTrack: Track | null }) => void;
  onRemoteParticipantUpdated?: (mapped: MappedLiveKitParticipant) => void;
  onRemoteParticipantRemoved?: (personId: number, identity: string) => void;
  onSpeakersChanged?: (levelsByPersonId: Record<number, number[]>) => void;
  onParticipantsSynced?: (participants: LiveKitParticipantDto[]) => void;
  onConnectionStateChanged?: (state: ConnectionState) => void;
  onConnectionQualityChanged?: (quality: string, isLocal: boolean) => void;
  onAudioPlaybackStatusChanged?: (canPlaybackAudio: boolean) => void;
  onMediaDeviceError?: (errorMessage: string) => void;
  onDisconnected?: (reason?: DisconnectReason) => void;
  isCancelled?: () => boolean;
  getDesiredMediaState?: () => { enableMic: boolean; enableVideo: boolean };
  resolvePersonId?: (identity: string, name?: string, metadata?: string) => number;
}

export interface ConnectLiveKitOptions {
  callId: number;
  enableVideo: boolean;
  startMuted?: boolean;
  forceRelay?: boolean;
  callbacks: ConnectLiveKitCallbacks;
}

export interface LiveKitConnectionResult {
  room: Room;
  credentials: LiveKitTokenResponse;
  participants: LiveKitParticipantDto[];
  mediaVerification: LocalTrackPublishVerification;
}

export const connectLiveKitCallRoom = async (
  options: ConnectLiveKitOptions
): Promise<LiveKitConnectionResult> => {
  const { callId, enableVideo, startMuted = false, forceRelay, callbacks } = options;
  const useRelayOnly = forceRelay ?? isLiveKitForceRelayEnabled();

  // 1. Ensure the LiveKit room exists on backend (non-fatal if handled by token endpoint)
  logLK('info', 'Calling EnsureRoom API', { callId });
  try {
    const ensureRes = await ensureLiveCallRoom(callId);
    logLK('info', 'EnsureRoom response received', {
      callId: ensureRes.callId,
      roomName: ensureRes.roomName,
      createdOrAlreadyExists: ensureRes.createdOrAlreadyExists,
    });
  } catch (err) {
    logLK('warn', `EnsureRoom warning for callId=${callId}`, {
      error: (err as any)?.message || String(err),
    });
  }

  if (callbacks.isCancelled?.()) {
    throw new Error('LiveKit connection cancelled before token fetch');
  }

  // 2. Obtain participant token & serverUrl from existing ASP.NET backend (NEVER log the token!)
  logLK('info', 'Requesting LiveKit participant token', { callId });
  const credentials = await getLiveCallToken(callId);
  const sanitizedUrl = sanitizeUrlForLog(credentials.serverUrl);

  logLK('info', 'LiveKit token metadata received (token redacted)', {
    callId,
    roomName: credentials.roomName,
    identity: credentials.identity,
    serverUrl: sanitizedUrl,
    expiresAtUtc: credentials.expiresAtUtc,
    hasToken: Boolean(credentials.participantToken),
  });

  if (isLikelyDevTunnelUrl(credentials.serverUrl)) {
    logLK('error', 'LiveKit serverUrl appears to point to a Dev Tunnel instead of LiveKit Cloud!', {
      serverUrl: sanitizedUrl,
      roomName: credentials.roomName,
    });
  }

  if (callbacks.isCancelled?.()) {
    throw new Error('LiveKit connection cancelled before room creation');
  }

  const roomOptions: RoomOptions = {
    adaptiveStream: false,
    dynacast: false,
    stopLocalTrackOnUnpublish: true,
    disconnectOnPageLeave: true,
    singlePeerConnection: true,
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    videoCaptureDefaults: {
      facingMode: 'user',
      resolution: VideoPresets.h720.resolution,
    },
    publishDefaults: {
      simulcast: false,
      backupCodec: false,
      red: false,
    },
  };

  logLK('info', 'Creating LiveKit Room instance (single-stream mode)', {
    callId,
    roomName: credentials.roomName,
    identity: credentials.identity,
    serverUrl: sanitizedUrl,
    forceRelayDiagnostic: useRelayOnly,
    simulcast: false,
    adaptiveStream: false,
    dynacast: false,
  });

  const room = new Room(roomOptions);
  const knownNameMap: Record<string, string> = {};
  let reconnectAttempts = 0;
  let lastSpeakerKey = '';

  const isActive = () => !callbacks.isCancelled?.();
  const resolveId = (identity: string, name?: string, metadata?: string) =>
    callbacks.resolvePersonId?.(identity, name || knownNameMap[identity], metadata) ??
    parsePersonIdFromMetadata(metadata) ??
    getStablePersonIdForIdentity(identity);

  const emitRemoteUpdate = (participant: RemoteParticipant, eventName: string) => {
    if (!isActive()) return;
    const pid = resolveId(participant.identity, participant.name, participant.metadata);
    const mapped = mapLiveKitParticipant(participant, false, knownNameMap, pid);
    logLK('info', `Remote participant update (${eventName})`, {
      roomName: room.name,
      remoteIdentity: participant.identity,
      name: participant.name,
      metadata: participant.metadata,
      personId: mapped.personId,
      hasSubscribedAudio: mapped.hasSubscribedAudio,
      hasSubscribedVideo: mapped.hasSubscribedVideo,
      hasVideoTrack: Boolean(mapped.videoTrack),
      hasAudioTrack: Boolean(mapped.audioTrack),
      isMuted: mapped.isMuted,
      isCameraEnabled: mapped.isCameraEnabled,
      isSharing: mapped.isSharing,
    });
    callbacks.onRemoteParticipantUpdated?.(mapped);
  };

  const emitLocalUpdate = (local: LocalParticipant, eventName: string) => {
    if (!isActive()) return;
    const micPub = local.getTrackPublication(Track.Source.Microphone);
    const camPub = local.getTrackPublication(Track.Source.Camera);
    const screenPub = local.getTrackPublication(Track.Source.ScreenShare);
    const primaryTracks = selectParticipantPrimaryTracks(local);
    logLK('info', `Local participant update (${eventName})`, {
      roomName: room.name,
      localIdentity: local.identity,
      mic: summarizeLocalPub(micPub),
      camera: summarizeLocalPub(camPub),
      screenShare: summarizeLocalPub(screenPub),
    });
    callbacks.onLocalStreamChanged?.(buildStreamFromParticipant(local), primaryTracks);
  };

  // Lifecycle & state events
  room.on(RoomEvent.Connected, () => {
    logLK('info', 'RoomEvent.Connected', {
      roomName: room.name,
      localIdentity: room.localParticipant.identity,
      remoteIdentities: Array.from(room.remoteParticipants.keys()),
      canPlaybackAudio: room.canPlaybackAudio,
    });
  });

  room.on(RoomEvent.SignalConnected, () => {
    logLK('info', 'RoomEvent.SignalConnected', {
      roomName: room.name,
      localIdentity: room.localParticipant.identity,
      serverUrl: sanitizedUrl,
    });
  });

  room.on(RoomEvent.ConnectionStateChanged, (state) => {
    logLK('info', 'RoomEvent.ConnectionStateChanged', {
      roomName: room.name || credentials.roomName,
      state,
      localIdentity: room.localParticipant.identity,
      remoteIdentities: Array.from(room.remoteParticipants.keys()),
    });
    if (isActive()) {
      callbacks.onConnectionStateChanged?.(state);
    }
  });

  room.on(RoomEvent.SignalReconnecting, () => {
    reconnectAttempts += 1;
    logLK('warn', 'RoomEvent.SignalReconnecting', {
      roomName: room.name,
      attempt: reconnectAttempts,
    });
  });

  room.on(RoomEvent.Reconnecting, () => {
    reconnectAttempts += 1;
    logLK('warn', 'RoomEvent.Reconnecting', {
      roomName: room.name,
      attempt: reconnectAttempts,
    });
  });

  room.on(RoomEvent.Reconnected, () => {
    logLK('info', 'RoomEvent.Reconnected', {
      roomName: room.name,
      attemptsBeforeRecovery: reconnectAttempts,
      remoteIdentities: Array.from(room.remoteParticipants.keys()),
      canPlaybackAudio: room.canPlaybackAudio,
    });
    reconnectAttempts = 0;

    if (!isActive()) return;
    callbacks.onAudioPlaybackStatusChanged?.(room.canPlaybackAudio);
    const desired = callbacks.getDesiredMediaState?.() ?? {
      enableMic: !startMuted,
      enableVideo,
    };
    const micPub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
    const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
    const needsMicSync =
      (desired.enableMic && (!micPub?.track || micPub.track.mediaStreamTrack?.readyState !== 'live' || micPub.isMuted)) ||
      (!desired.enableMic && Boolean(micPub && !micPub.isMuted));
    const needsCamSync =
      (desired.enableVideo && (!camPub?.track || camPub.track.mediaStreamTrack?.readyState !== 'live' || camPub.isMuted)) ||
      (!desired.enableVideo && Boolean(camPub?.track));
    if (needsMicSync || needsCamSync) {
      logLK('info', 'Syncing/republishing local tracks after reconnect', { needsMicSync, needsCamSync, desired });
      void ensureLiveKitLocalTracks(room, desired, 'reconnect').then(() => {
        emitLocalUpdate(room.localParticipant, 'ReconnectedSync');
      });
    } else {
      emitLocalUpdate(room.localParticipant, 'ReconnectedSync');
    }
    room.remoteParticipants.forEach((remote) => {
      emitRemoteUpdate(remote, 'ReconnectedSync');
    });
  });

  room.on(RoomEvent.Disconnected, (reason) => {
    logLK('warn', 'RoomEvent.Disconnected', {
      roomName: room.name || credentials.roomName,
      reason: describeDisconnectReason(reason),
      remoteIdentities: Array.from(room.remoteParticipants.keys()),
    });
    if (isActive()) {
      callbacks.onDisconnected?.(reason);
    }
  });

  room.on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
    const isLocal = participant instanceof LocalParticipant;
    logLK('info', 'RoomEvent.ConnectionQualityChanged', {
      roomName: room.name,
      identity: participant.identity,
      isLocal,
      quality,
    });
    if (isActive()) {
      callbacks.onConnectionQualityChanged?.(String(quality), isLocal);
    }
  });

  // Participant events
  room.on(RoomEvent.ParticipantConnected, (participant) => {
    logLK('info', 'RoomEvent.ParticipantConnected', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      name: participant.name,
    });
    emitRemoteUpdate(participant, 'ParticipantConnected');
  });

  room.on(RoomEvent.ParticipantActive, (participant) => {
    logLK('info', 'RoomEvent.ParticipantActive', {
      roomName: room.name,
      identity: participant.identity,
      isLocal: participant instanceof LocalParticipant,
    });
  });

  room.on(RoomEvent.ParticipantDisconnected, (participant, reason) => {
    const pid = resolveId(participant.identity, participant.name, participant.metadata);
    logLK('info', 'RoomEvent.ParticipantDisconnected', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      personId: pid,
      reason: describeDisconnectReason(reason),
    });
    if (isActive()) {
      callbacks.onRemoteParticipantRemoved?.(pid, participant.identity);
    }
  });

  // Track publication & subscription events
  room.on(RoomEvent.TrackPublished, (pub, participant) => {
    logLK('info', 'RoomEvent.TrackPublished', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      trackSid: pub.trackSid,
      kind: pub.kind,
      source: pub.source,
      isSubscribed: pub.isSubscribed,
    });
    emitRemoteUpdate(participant, 'TrackPublished');
  });

  room.on(RoomEvent.TrackUnpublished, (pub, participant) => {
    logLK('info', 'RoomEvent.TrackUnpublished', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      trackSid: pub.trackSid,
      kind: pub.kind,
      source: pub.source,
    });
    if (pub.track) {
      try {
        pub.track.detach().forEach((el) => {
          if ('pause' in el && typeof el.pause === 'function') el.pause();
          el.srcObject = null;
        });
      } catch {}
    }
    emitRemoteUpdate(participant, 'TrackUnpublished');
  });

  room.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
    logLK('info', 'RoomEvent.TrackSubscribed', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      kind: track.kind,
      source: pub.source,
      trackSid: pub.trackSid,
      canPlaybackAudio: room.canPlaybackAudio,
    });
    if (track.kind === Track.Kind.Audio && isActive()) {
      callbacks.onAudioPlaybackStatusChanged?.(room.canPlaybackAudio);
    }
    emitRemoteUpdate(participant, 'TrackSubscribed');
  });

  room.on(RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
    logLK('info', 'RoomEvent.TrackUnsubscribed', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      kind: track.kind,
      source: pub.source,
      trackSid: pub.trackSid,
    });
    try {
      track.detach().forEach((el) => {
        if ('pause' in el && typeof el.pause === 'function') el.pause();
        el.srcObject = null;
      });
    } catch {}
    emitRemoteUpdate(participant, 'TrackUnsubscribed');
  });

  room.on(RoomEvent.TrackSubscriptionFailed, (trackSid, participant, reason) => {
    logLK('error', 'RoomEvent.TrackSubscriptionFailed', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      trackSid,
      reason,
    });
  });

  room.on(RoomEvent.TrackSubscriptionStatusChanged, (pub, status, participant) => {
    logLK('info', 'RoomEvent.TrackSubscriptionStatusChanged', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      trackSid: pub.trackSid,
      kind: pub.kind,
      source: pub.source,
      status,
    });
  });

  room.on(RoomEvent.TrackStreamStateChanged, (pub, streamState, participant) => {
    logLK('info', 'RoomEvent.TrackStreamStateChanged', {
      roomName: room.name,
      remoteIdentity: participant.identity,
      trackSid: pub.trackSid,
      kind: pub.kind,
      streamState,
    });
  });

  room.on(RoomEvent.TrackMuted, (pub, participant) => {
    logLK('info', 'RoomEvent.TrackMuted', {
      roomName: room.name,
      identity: participant.identity,
      isLocal: participant instanceof LocalParticipant,
      trackSid: pub.trackSid,
      kind: pub.kind,
      source: pub.source,
    });
    if (participant instanceof RemoteParticipant) {
      emitRemoteUpdate(participant, 'TrackMuted');
    } else if (participant instanceof LocalParticipant) {
      emitLocalUpdate(participant, 'LocalTrackMuted');
    }
  });

  room.on(RoomEvent.TrackUnmuted, (pub, participant) => {
    logLK('info', 'RoomEvent.TrackUnmuted', {
      roomName: room.name,
      identity: participant.identity,
      isLocal: participant instanceof LocalParticipant,
      trackSid: pub.trackSid,
      kind: pub.kind,
      source: pub.source,
    });
    if (participant instanceof RemoteParticipant) {
      emitRemoteUpdate(participant, 'TrackUnmuted');
    } else if (participant instanceof LocalParticipant) {
      emitLocalUpdate(participant, 'LocalTrackUnmuted');
    }
  });

  room.on(RoomEvent.LocalTrackPublished, (pub) => {
    logLK('info', 'RoomEvent.LocalTrackPublished', {
      roomName: room.name,
      localIdentity: room.localParticipant.identity,
      publication: summarizeLocalPub(pub),
    });
    emitLocalUpdate(room.localParticipant, 'LocalTrackPublished');
  });

  room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
    logLK('info', 'RoomEvent.LocalTrackUnpublished', {
      roomName: room.name,
      localIdentity: room.localParticipant.identity,
      publication: summarizeLocalPub(pub),
    });
    emitLocalUpdate(room.localParticipant, 'LocalTrackUnpublished');
  });

  room.on(RoomEvent.LocalTrackSubscribed, (pub) => {
    logLK('info', 'RoomEvent.LocalTrackSubscribed (remote peer subscribed to our track)', {
      roomName: room.name,
      localIdentity: room.localParticipant.identity,
      trackSid: pub.trackSid,
      kind: pub.kind,
      source: pub.source,
    });
  });

  // Autoplay & device diagnostics
  room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
    logLK('info', 'RoomEvent.AudioPlaybackStatusChanged', {
      roomName: room.name,
      canPlaybackAudio: room.canPlaybackAudio,
    });
    if (isActive()) {
      callbacks.onAudioPlaybackStatusChanged?.(room.canPlaybackAudio);
    }
  });

  room.on(RoomEvent.VideoPlaybackStatusChanged, () => {
    logLK('info', 'RoomEvent.VideoPlaybackStatusChanged', {
      roomName: room.name,
      canPlaybackVideo: room.canPlaybackVideo,
    });
  });

  room.on(RoomEvent.MediaDevicesError, (err) => {
    const reason = describeMediaDeviceError(err);
    logLK('error', 'RoomEvent.MediaDevicesError', { roomName: room.name, reason });
    if (isActive()) {
      callbacks.onMediaDeviceError?.(reason);
    }
  });

  room.on(RoomEvent.MediaDevicesChanged, () => {
    logLK('info', 'RoomEvent.MediaDevicesChanged', { roomName: room.name });
  });

  room.on(RoomEvent.EncryptionError, (err) => {
    logLK('error', 'RoomEvent.EncryptionError', {
      roomName: room.name,
      error: (err as any)?.message || String(err),
    });
  });

  room.on(RoomEvent.DCBufferStatusChanged, (isLow, kind) => {
    logLK(isLow ? 'info' : 'warn', 'RoomEvent.DCBufferStatusChanged', {
      roomName: room.name,
      kind,
      isLow,
    });
  });

  room.on(RoomEvent.DataReceived, (payload, participant, kind, topic) => {
    logLK('info', 'RoomEvent.DataReceived', {
      roomName: room.name,
      fromIdentity: participant?.identity,
      kind,
      topic,
      byteLength: payload?.byteLength ?? 0,
    });
  });

  room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    if (!isActive()) return;
    const speakerIds = speakers.map((s) => s.identity).sort().join(',');
    if (speakerIds !== lastSpeakerKey) {
      lastSpeakerKey = speakerIds;
      if (speakers.length > 0) {
        logLK('info', 'RoomEvent.ActiveSpeakersChanged', {
          roomName: room.name,
          speakers: speakers.map((s) => ({
            identity: s.identity,
            audioLevel: Number((s.audioLevel || 0).toFixed(2)),
          })),
        });
      }
    }
    const levels: Record<number, number[]> = {};
    for (const sp of speakers) {
      const pid = resolveId(sp.identity, sp.name);
      const lvl = Math.max(0.15, Math.min(1, sp.audioLevel || 0.5));
      levels[pid] = [
        Math.round(lvl * 14),
        Math.round(lvl * 22),
        Math.round(lvl * 18),
        Math.round(lvl * 12),
        Math.round(lvl * 16),
      ];
    }
    callbacks.onSpeakersChanged?.(levels);
  });

  // 3. Attach PC / ICE / DataChannel diagnostics listener BEFORE connect so early events are logged
  roomDiagnosticCleanups.set(room, attachEngineDiagnostics(room, credentials.roomName));

  // 4. Connect directly to LiveKit Cloud (optional relay-only mode for ICE diagnostics only)
  const connectOptions: RoomConnectOptions = {
    autoSubscribe: true,
    ...(useRelayOnly ? { rtcConfig: { iceTransportPolicy: 'relay' } } : {}),
  };

  logLK('info', 'Calling room.connect()', {
    callId,
    roomName: credentials.roomName,
    serverUrl: sanitizedUrl,
    autoSubscribe: true,
    forceRelayDiagnostic: useRelayOnly,
  });

  try {
    await room.connect(credentials.serverUrl, credentials.participantToken, connectOptions);
    logLK('info', 'room.connect() resolved', {
      callId,
      roomName: room.name,
      localIdentity: room.localParticipant.identity,
      state: room.state,
      remoteIdentities: Array.from(room.remoteParticipants.keys()),
    });
  } catch (connectErr) {
    logLK('error', 'room.connect() failed', {
      callId,
      roomName: credentials.roomName,
      serverUrl: sanitizedUrl,
      forceRelayDiagnostic: useRelayOnly,
      error: (connectErr as any)?.message || String(connectErr),
    });
    await disconnectLiveKitRoom(room);
    throw connectErr;
  }

  // Re-attach PC diagnostics after connect resolves (ensures newly created PCs are hooked)
  const oldCleanup = roomDiagnosticCleanups.get(room);
  if (oldCleanup) oldCleanup();
  roomDiagnosticCleanups.set(room, attachEngineDiagnostics(room, room.name || credentials.roomName));

  if (callbacks.isCancelled?.()) {
    await disconnectLiveKitRoom(room);
    throw new Error('LiveKit connection superseded after connect');
  }

  callbacks.onAudioPlaybackStatusChanged?.(room.canPlaybackAudio);

  // 5. Publish and verify local microphone (and camera when video enabled)
  const mediaVerification = await ensureLiveKitLocalTracks(
    room,
    {
      enableMic: !startMuted,
      enableVideo,
    },
    'initial-join'
  );

  emitLocalUpdate(room.localParticipant, 'InitialJoin');

  // 6. Fetch server participant list & map identities/names (exclude local user)
  let serverParticipants: LiveKitParticipantDto[] = [];
  try {
    logLK('info', 'Fetching Live/Participants', { callId });
    serverParticipants = await getLiveCallParticipants(callId);
    const localId = room.localParticipant.identity;
    const remoteServerParticipants = serverParticipants.filter(
      (p) => !p.identity || p.identity !== localId
    );
    logLK('info', 'Live/Participants response received', {
      callId,
      count: serverParticipants.length,
      remoteCount: remoteServerParticipants.length,
      identities: serverParticipants.map((p) => p.identity),
    });
    for (const p of serverParticipants) {
      if (p.identity && p.name) {
        knownNameMap[p.identity] = p.name;
      }
    }
    if (isActive()) {
      callbacks.onParticipantsSynced?.(remoteServerParticipants);
    }
  } catch (err) {
    logLK('warn', `Could not fetch participants list for callId=${callId}`, {
      error: (err as any)?.message || String(err),
    });
  }

  // 7. Emit any remote participants already in the room (with subscribed tracks)
  room.remoteParticipants.forEach((remote) => {
    if (remote.identity && remote.identity === room.localParticipant.identity) return;
    emitRemoteUpdate(remote, 'InitialRoomSync');
  });

  return { room, credentials, participants: serverParticipants, mediaVerification };
};
