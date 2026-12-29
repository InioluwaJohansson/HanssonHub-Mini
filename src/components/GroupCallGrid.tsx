import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Mic, MicOff, Users, VideoOff } from 'lucide-react';
import { Track } from 'livekit-client';
import { LiveKitTrackVideo, useRemoteVoiceModulationBars } from './LiveKitMedia';
import { AuthImage } from './AuthMedia';
import { FilePriority } from '../utils/fileLoader';

export interface GroupCallParticipantTileData {
  personId: number;
  name: string;
  imageUrl?: string;
  isMe?: boolean;
  statusText: string;
  isConnected: boolean;
  isMuted: boolean;
  isCameraEnabled: boolean;
  videoTrack: Track | null;
  audioTrack: Track | null;
  stream?: MediaStream;
  fallbackAudioLevels?: number[];
  localAnalyserData?: number[];
}

interface GroupVideoTileProps {
  participant: GroupCallParticipantTileData;
  accentColor: string;
  isFocusedMain?: boolean;
  isSelected?: boolean;
  isStripTile?: boolean;
  mirrorLocalCamera?: boolean;
  onSelect?: () => void;
  onVideoRef?: (el: HTMLVideoElement | null) => void;
}

const GroupVideoTile: React.FC<GroupVideoTileProps> = ({
  participant,
  accentColor,
  isFocusedMain = false,
  isSelected = false,
  isStripTile = false,
  mirrorLocalCamera = true,
  onSelect,
  onVideoRef,
}) => {
  const remoteBars = useRemoteVoiceModulationBars(
    participant.isMe ? null : participant.audioTrack,
    participant.isMe ? undefined : participant.stream,
    participant.isMe ? undefined : participant.fallbackAudioLevels,
    !participant.isMe && !participant.isMuted,
    participant.isMuted
  );

  const liveLevel = useMemo(() => {
    if (participant.isMuted) return 0;
    if (participant.isMe) {
      const arr = participant.localAnalyserData || [];
      if (arr.length === 0) return 0;
      const peak = Math.max(...arr);
      return peak > 28 ? Math.min(1, (peak - 28) / 80) : 0;
    }
    const peak = Math.max(...remoteBars, 6);
    return peak > 10 ? Math.min(1, (peak - 10) / 28) : 0;
  }, [participant.isMuted, participant.isMe, participant.localAnalyserData, remoteBars]);

  const isSpeaking = !participant.isMuted && liveLevel > 0.16;

  const hasVideo =
    Boolean(participant.videoTrack && participant.videoTrack.mediaStreamTrack?.readyState !== 'ended') ||
    Boolean(participant.stream && participant.stream.getVideoTracks().some((t) => t.readyState === 'live'));

  const showBars = participant.isMe
    ? [0, 1, 2].map((i) => {
        const val = (participant.localAnalyserData || [])[i % Math.max(1, (participant.localAnalyserData || []).length)] || 12;
        return Math.max(3, Math.min(11, Math.round(val / 7.5)));
      })
    : [remoteBars[1] ?? 6, remoteBars[3] ?? 6, remoteBars[5] ?? 6].map((h) =>
        Math.max(3, Math.min(11, Math.round(h / 3.4)))
      );

  const handleClick = (e: React.MouseEvent) => {
    if (onSelect) {
      e.stopPropagation();
      onSelect();
    }
  };

  return (
    <motion.div
      layout={!isFocusedMain}
      onClick={handleClick}
      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
      style={
        isSelected && isStripTile
          ? { boxShadow: `0 0 0 2.5px ${accentColor}, 0 10px 24px rgba(0,0,0,0.48)` }
          : isSpeaking && isStripTile
          ? { boxShadow: `0 0 0 2px ${accentColor}, 0 8px 20px rgba(0,0,0,0.4)` }
          : undefined
      }
      className={`relative overflow-hidden bg-zinc-900 flex items-center justify-center select-none ${
        isFocusedMain
          ? 'w-full h-full rounded-none'
          : 'w-[104px] h-[136px] sm:w-[116px] sm:h-[148px] shrink-0 rounded-2xl border border-white/20 shadow-xl cursor-pointer active:scale-[0.97] transition-transform'
      }`}
    >
      {hasVideo ? (
        <LiveKitTrackVideo
          track={participant.videoTrack}
          fallbackStream={participant.stream}
          muted={true}
          className={`w-full h-full object-cover ${participant.isMe && mirrorLocalCamera ? 'scale-x-[-1]' : ''}`}
          videoRefCallback={onVideoRef}
        />
      ) : (
        <>
          {/* Blurred avatar backdrop when camera is off */}
          {participant.imageUrl && (
            <div className="absolute inset-0 scale-125 opacity-35 blur-2xl pointer-events-none">
              <AuthImage
                src={participant.imageUrl}
                alt=""
                className="w-full h-full object-cover"
                priority={FilePriority.LOW}
              />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/45 to-black/80 pointer-events-none" />
          <div className="relative z-10 flex flex-col items-center text-center gap-2 p-2.5">
            <div className="relative">
              {isSpeaking && (
                <motion.div
                  animate={{ scale: [1, 1.28, 1], opacity: [0.55, 0.15, 0.55] }}
                  transition={{ duration: 1.2, repeat: Infinity }}
                  style={{ backgroundColor: accentColor }}
                  className="absolute inset-0 rounded-full blur-md"
                />
              )}
              <div
                style={isSpeaking ? { borderColor: accentColor } : undefined}
                className={`${
                  isStripTile ? 'w-12 h-12 text-base' : 'w-24 h-24 sm:w-28 sm:h-28 text-4xl'
                } relative bg-zinc-800 border-2 border-white/25 rounded-full flex items-center justify-center font-black overflow-hidden shadow-2xl text-white`}
              >
                {participant.imageUrl ? (
                  <AuthImage
                    src={participant.imageUrl}
                    alt={participant.name}
                    className="w-full h-full object-cover"
                    priority={FilePriority.NORMAL}
                    fallback={<span>{participant.name.charAt(0).toUpperCase()}</span>}
                  />
                ) : (
                  participant.name.charAt(0).toUpperCase()
                )}
              </div>
            </div>
            {!isStripTile && (
              <div className="flex flex-col items-center gap-1 mt-1">
                <p className="text-base font-black text-white drop-shadow">{participant.name}</p>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/85 bg-black/45 px-3 py-0.5 rounded-full backdrop-blur-md border border-white/10">
                  {!participant.isCameraEnabled ? (
                    <>
                      <VideoOff size={12} className="text-zinc-300" />
                      Camera off
                    </>
                  ) : (
                    participant.statusText
                  )}
                </span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Subtle bottom scrim on strip tiles for name legibility */}
      {isStripTile && (
        <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none" />
      )}

      {/* Top-right mute / speaking indicator (strip tiles) */}
      {isStripTile && (
        <div className="absolute top-1.5 right-1.5 z-20 flex items-center gap-1 pointer-events-none">
          {participant.isMuted ? (
            <span
              className="w-5 h-5 rounded-full bg-rose-600/90 border border-rose-400/50 text-white flex items-center justify-center shadow-md backdrop-blur-sm"
              title="Muted"
            >
              <MicOff size={10} />
            </span>
          ) : isSpeaking ? (
            <span
              style={{ backgroundColor: `${accentColor}dd` }}
              className="h-5 px-1.5 rounded-full border border-white/20 flex items-center gap-0.5 shadow-md backdrop-blur-sm overflow-hidden"
              title="Speaking"
            >
              {showBars.map((h, i) => (
                <motion.span
                  key={i}
                  className="w-0.5 bg-white rounded-full"
                  animate={{ height: h }}
                  transition={{ duration: 0.08 }}
                  style={{ height: 4 }}
                />
              ))}
            </span>
          ) : null}
        </div>
      )}

      {/* Bottom-left name pill on strip tiles */}
      {isStripTile && (
        <div className="absolute bottom-1.5 left-1.5 right-1.5 z-20 flex items-center pointer-events-none">
          <div className="flex items-center gap-1 bg-black/60 backdrop-blur-md border border-white/15 rounded-full pl-1 pr-2 py-0.5 max-w-full shadow">
            <div className="w-3.5 h-3.5 rounded-full overflow-hidden shrink-0 bg-zinc-700 flex items-center justify-center text-[7px] font-bold text-white">
              {participant.imageUrl ? (
                <AuthImage
                  src={participant.imageUrl}
                  alt={participant.name}
                  className="w-full h-full object-cover"
                  priority={FilePriority.LOW}
                  fallback={<span>{participant.name.charAt(0).toUpperCase()}</span>}
                />
              ) : (
                participant.name.charAt(0).toUpperCase()
              )}
            </div>
            <span className="text-[9.5px] font-bold text-white truncate">
              {participant.isMe ? 'You' : participant.name}
            </span>
          </div>
        </div>
      )}
    </motion.div>
  );
};

interface GroupVideoCallViewProps {
  groupName: string;
  groupImageUrl?: string;
  callDurationFormatted: string;
  participants: GroupCallParticipantTileData[];
  accentColor: string;
  controlsVisible: boolean;
  mirrorLocalCamera?: boolean;
  onRemoteVideoRef: (personId: number, el: HTMLVideoElement | null) => void;
  onLocalVideoRef: (el: HTMLVideoElement | null) => void;
}

export const GroupVideoCallView: React.FC<GroupVideoCallViewProps> = ({
  groupName,
  groupImageUrl,
  callDurationFormatted,
  participants,
  accentColor,
  controlsVisible,
  mirrorLocalCamera = true,
  onRemoteVideoRef,
  onLocalVideoRef,
}) => {
  const [focusedId, setFocusedId] = useState<number | null>(null);

  const remoteParticipants = useMemo(
    () => participants.filter((p) => !p.isMe),
    [participants]
  );

  // Pick initial/fallback focused tile: prefer currently selected id, otherwise first remote with live video, then first remote, then local
  const activeFocus = useMemo(() => {
    if (participants.length === 0) return null;
    if (focusedId !== null) {
      const found = participants.find((p) => p.personId === focusedId);
      if (found) return found;
    }
    const remoteWithVideo = remoteParticipants.find(
      (p) =>
        Boolean(p.videoTrack && p.videoTrack.mediaStreamTrack?.readyState !== 'ended') ||
        Boolean(p.stream && p.stream.getVideoTracks().some((t) => t.readyState === 'live'))
    );
    return remoteWithVideo || remoteParticipants[0] || participants[0];
  }, [focusedId, participants, remoteParticipants]);

  // Keep focusedId synced if the focused participant leaves
  useEffect(() => {
    if (activeFocus && focusedId !== null && !participants.some((p) => p.personId === focusedId)) {
      setFocusedId(activeFocus.personId);
    }
  }, [activeFocus, focusedId, participants]);

  // Bottom horizontal slider shows all participants (so users can tap any tile to switch focus)
  const stripParticipants = useMemo(() => {
    if (participants.length <= 1) return [];
    return participants;
  }, [participants]);

  return (
    <div className="fixed inset-0 z-0 bg-zinc-950 overflow-hidden">
      {/* FULL-SCREEN FOCUSED VIDEO TRACK (occupies entire screen behind all overlays) */}
      <div className="fixed inset-0 w-full h-full z-0">
        {activeFocus ? (
          <GroupVideoTile
            participant={activeFocus}
            accentColor={accentColor}
            isFocusedMain
            mirrorLocalCamera={mirrorLocalCamera}
            onVideoRef={(el) =>
              activeFocus.isMe
                ? onLocalVideoRef(el)
                : onRemoteVideoRef(activeFocus.personId, el)
            }
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-center gap-3 px-6 bg-zinc-950">
            <div className="w-24 h-24 rounded-full bg-zinc-900/90 border border-white/15 flex items-center justify-center shadow-2xl overflow-hidden">
              {groupImageUrl ? (
                <AuthImage
                  src={groupImageUrl}
                  alt={groupName}
                  className="w-full h-full object-cover"
                  priority={FilePriority.NORMAL}
                  fallback={<Users size={38} className="text-white/60" />}
                />
              ) : (
                <Users size={38} className="text-white/60" />
              )}
            </div>
            <p className="text-sm font-bold text-white/90">Waiting for group members to join...</p>
          </div>
        )}

        {/* Ambient top gradient scrim so E2EE + Group Header always read cleanly */}
        <div className="absolute top-0 inset-x-0 h-44 bg-gradient-to-b from-black/80 via-black/35 to-transparent pointer-events-none z-10" />
        {/* Bottom scrim visible when overlay strip & controls are visible */}
        <AnimatePresence>
          {controlsVisible && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="absolute bottom-0 inset-x-0 h-72 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none z-10"
            />
          )}
        </AnimatePresence>
      </div>

      {/* Group Chat Image, Name & Duration — directly below the END-TO-END ENCRYPTED badge */}
      <div className="fixed top-12 left-16 right-16 z-[260] flex flex-col items-center text-center pointer-events-none select-none">
        <div className="flex items-center gap-2 bg-black/50 backdrop-blur-md border border-white/15 rounded-full pl-1.5 pr-3.5 py-1 shadow-lg max-w-full">
          <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-800 border border-white/25 flex items-center justify-center shrink-0">
            {groupImageUrl ? (
              <AuthImage
                src={groupImageUrl}
                alt={groupName}
                className="w-full h-full object-cover"
                priority={FilePriority.NORMAL}
                fallback={<Users size={13} className="text-white/80" />}
              />
            ) : (
              <Users size={13} className="text-white/80" />
            )}
          </div>
          <span className="text-xs sm:text-sm font-black text-white truncate max-w-[165px] sm:max-w-[230px] drop-shadow">
            {groupName}
          </span>
        </div>
        <span className="text-zinc-200 font-mono text-xs mt-1.5 leading-none drop-shadow-md font-bold tabular-nums">
          {callDurationFormatted}
        </span>
      </div>

      {/* Focused participant tiny indicator badge (top-left under minimize button when focused on a remote person) */}
      {activeFocus && !activeFocus.isMe && (
        <div className="fixed top-[104px] left-4 z-[255] pointer-events-none">
          <div className="flex items-center gap-1.5 bg-black/45 backdrop-blur-md border border-white/15 rounded-full pl-1 pr-2.5 py-0.5 shadow">
            <div className="w-4 h-4 rounded-full overflow-hidden bg-zinc-800 flex items-center justify-center text-[8px] font-bold text-white shrink-0">
              {activeFocus.imageUrl ? (
                <AuthImage
                  src={activeFocus.imageUrl}
                  alt={activeFocus.name}
                  className="w-full h-full object-cover"
                  priority={FilePriority.LOW}
                  fallback={<span>{activeFocus.name.charAt(0).toUpperCase()}</span>}
                />
              ) : (
                activeFocus.name.charAt(0).toUpperCase()
              )}
            </div>
            <span className="text-[10px] font-bold text-white truncate max-w-[130px]">
              {activeFocus.name}
            </span>
            {activeFocus.isMuted && <MicOff size={10} className="text-rose-400 shrink-0" />}
          </div>
        </div>
      )}

      {/* Horizontal Slidable Video Tile Strip just above the floating call controls holder */}
      <AnimatePresence>
        {controlsVisible && stripParticipants.length > 0 && (
          <motion.div
            key="group-video-strip"
            initial={{ opacity: 0, y: 36 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32, opacity: { duration: 0.22 } }}
            onClick={(e) => e.stopPropagation()}
            className="fixed bottom-[136px] left-0 right-0 z-[265] px-3 pointer-events-auto"
          >
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1.5 pt-1 px-1 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {stripParticipants.map((p) => {
                const isSelected = activeFocus?.personId === p.personId;
                return (
                  <div key={p.isMe ? 'local-tile' : `remote-${p.personId}`} className="snap-start">
                    <GroupVideoTile
                      participant={p}
                      accentColor={accentColor}
                      isStripTile
                      isSelected={isSelected}
                      mirrorLocalCamera={mirrorLocalCamera}
                      onSelect={() => setFocusedId(p.personId)}
                      onVideoRef={(el) => {
                        // Avoid overwriting ref of main focused tile with strip duplicate
                        if (isSelected) return;
                        if (p.isMe) onLocalVideoRef(el);
                        else onRemoteVideoRef(p.personId, el);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface GroupAudioTileProps {
  participant: GroupCallParticipantTileData;
  accentColor: string;
  isFeatured?: boolean;
}

const GroupAudioTile: React.FC<GroupAudioTileProps> = ({
  participant,
  accentColor,
  isFeatured = false,
}) => {
  const bars = useRemoteVoiceModulationBars(
    participant.audioTrack,
    participant.stream,
    participant.fallbackAudioLevels,
    !participant.isMuted,
    participant.isMuted
  );

  const peak = Math.max(...bars, 6);
  const isSpeaking = !participant.isMuted && peak > 11;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 380, damping: 26 }}
      style={
        isSpeaking
          ? { boxShadow: `0 0 0 2px ${accentColor}, 0 12px 30px rgba(0,0,0,0.32)` }
          : undefined
      }
      className={`relative rounded-3xl bg-black/35 backdrop-blur-xl border border-white/15 flex flex-col items-center justify-center text-center gap-3 overflow-hidden shadow-lg ${
        isFeatured ? 'p-8 min-h-[240px]' : 'p-4 min-h-[175px]'
      }`}
    >
      {/* Top-right mute / speaking status pill */}
      <div className="absolute top-2.5 right-2.5 z-10">
        {participant.isMuted ? (
          <span
            className="w-6 h-6 rounded-full bg-rose-600/85 border border-rose-400/50 text-white flex items-center justify-center shadow"
            title="Muted"
          >
            <MicOff size={11} />
          </span>
        ) : (
          <span
            style={
              isSpeaking
                ? { backgroundColor: `${accentColor}40`, borderColor: accentColor, color: '#FFFFFF' }
                : undefined
            }
            className={`w-6 h-6 rounded-full border flex items-center justify-center transition-colors ${
              isSpeaking
                ? 'shadow'
                : 'bg-white/10 border-white/15 text-emerald-300'
            }`}
            title={isSpeaking ? 'Speaking' : 'Active'}
          >
            <Mic size={11} />
          </span>
        )}
      </div>

      {/* Circular Avatar with animated WhatsApp speaking halo */}
      <div className="relative">
        {isSpeaking && (
          <>
            <motion.div
              animate={{ scale: [1, 1.32, 1], opacity: [0.5, 0.08, 0.5] }}
              transition={{ duration: 1.4, repeat: Infinity }}
              style={{ backgroundColor: accentColor }}
              className="absolute inset-0 rounded-full blur-md"
            />
            <motion.div
              animate={{ scale: [1, 1.18, 1], opacity: [0.7, 0.25, 0.7] }}
              transition={{ duration: 0.9, repeat: Infinity }}
              style={{ borderColor: accentColor }}
              className="absolute -inset-1 rounded-full border-2"
            />
          </>
        )}
        <div
          style={isSpeaking ? { borderColor: accentColor } : undefined}
          className={`${
            isFeatured ? 'w-24 h-24 text-3xl' : 'w-16 h-16 sm:w-20 sm:h-20 text-2xl'
          } relative bg-zinc-800/90 border-2 border-white/25 rounded-full flex items-center justify-center font-black overflow-hidden shadow-xl text-white`}
        >
          {participant.imageUrl ? (
            <AuthImage
              src={participant.imageUrl}
              alt={participant.name}
              className="w-full h-full object-cover"
              priority={FilePriority.NORMAL}
              fallback={<span>{participant.name.charAt(0).toUpperCase()}</span>}
            />
          ) : (
            participant.name.charAt(0).toUpperCase()
          )}
        </div>
      </div>

      {/* Participant Name & Status */}
      <div className="min-w-0 w-full px-1">
        <p
          className={`${
            isFeatured ? 'text-base' : 'text-xs sm:text-sm'
          } font-extrabold text-white truncate drop-shadow-sm`}
        >
          {participant.name}
        </p>
        <p className="text-[10px] font-semibold text-white/70 mt-0.5 truncate">
          {participant.isMuted
            ? 'Muted'
            : isSpeaking
            ? 'Speaking'
            : participant.statusText}
        </p>
      </div>

      {/* Real-time Voice Modulation Bars (strictly contained inside parent box) */}
      {participant.isMuted ? (
        <div className="h-6 flex items-center justify-center opacity-50 overflow-hidden">
          <span className="text-[9px] font-black uppercase tracking-widest text-rose-300">
            Mic Off
          </span>
        </div>
      ) : (
        <div className="flex items-end justify-center gap-1 h-6 overflow-hidden" aria-label={`${participant.name} voice activity`}>
          {bars.map((barHeight, i) => (
            <motion.div
              key={i}
              style={{
                backgroundColor: isSpeaking ? accentColor : 'rgba(255,255,255,0.45)',
              }}
              className="w-1 h-full rounded-full origin-bottom"
              animate={{
                scaleY: Math.max(0.18, Math.min(1, barHeight / 38)),
                opacity: barHeight > 9 ? 1 : 0.45,
              }}
              transition={{ duration: 0.07, ease: 'easeOut' }}
            />
          ))}
        </div>
      )}
    </motion.div>
  );
};

interface GroupAudioCallViewProps {
  groupName: string;
  groupImageUrl?: string;
  callDurationFormatted: string;
  participants: GroupCallParticipantTileData[];
  accentColor: string;
}

export const GroupAudioCallView: React.FC<GroupAudioCallViewProps> = ({
  groupName,
  groupImageUrl,
  callDurationFormatted,
  participants,
  accentColor,
}) => {
  const remoteParticipants = participants.filter((p) => !p.isMe);
  const count = remoteParticipants.length;

  return (
    <div className="w-full h-full flex flex-col items-center justify-center pt-28 pb-28 px-4 max-w-lg mx-auto">
      {/* Group Chat Image, Name & Duration — directly below END-TO-END ENCRYPTED badge */}
      <div className="fixed top-12 left-16 right-16 z-[260] flex flex-col items-center text-center pointer-events-none select-none">
        <div className="flex items-center gap-2 bg-black/45 backdrop-blur-md border border-white/15 rounded-full pl-1.5 pr-3.5 py-1 shadow-lg max-w-full">
          <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-800 border border-white/25 flex items-center justify-center shrink-0">
            {groupImageUrl ? (
              <AuthImage
                src={groupImageUrl}
                alt={groupName}
                className="w-full h-full object-cover"
                priority={FilePriority.NORMAL}
                fallback={<Users size={13} className="text-white/80" />}
              />
            ) : (
              <Users size={13} className="text-white/80" />
            )}
          </div>
          <span className="text-xs sm:text-sm font-black text-white truncate max-w-[180px] sm:max-w-[240px] drop-shadow">
            {groupName}
          </span>
        </div>
        <span className="text-zinc-200 font-mono text-xs mt-1.5 leading-none drop-shadow-md font-bold tabular-nums">
          {callDurationFormatted}
        </span>
      </div>

      {/* WhatsApp-style Adaptive Participant Audio Tiles */}
      <div className="flex-1 w-full flex flex-col justify-center min-h-0 py-2">
        {count === 0 ? (
          <div className="flex flex-col items-center justify-center text-center gap-3 p-8 rounded-3xl bg-black/30 backdrop-blur-md border border-white/15">
            <Users size={36} className="text-white/60" />
            <p className="text-sm font-bold text-white/90">Waiting for participants to join...</p>
          </div>
        ) : count === 1 ? (
          <div className="w-full max-w-xs mx-auto">
            <GroupAudioTile
              participant={remoteParticipants[0]}
              accentColor={accentColor}
              isFeatured
            />
          </div>
        ) : count === 3 ? (
          /* WhatsApp 3-card layout: 2 side-by-side on top, 1 centered wide below */
          <div className="w-full flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              {remoteParticipants.slice(0, 2).map((p) => (
                <GroupAudioTile key={p.personId} participant={p} accentColor={accentColor} />
              ))}
            </div>
            <GroupAudioTile
              participant={remoteParticipants[2]}
              accentColor={accentColor}
            />
          </div>
        ) : (
          <div className="w-full grid grid-cols-2 gap-3 max-h-full overflow-y-auto pr-0.5">
            {remoteParticipants.map((p) => (
              <GroupAudioTile key={p.personId} participant={p} accentColor={accentColor} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
