import React, { useState, useEffect, useRef, useMemo, ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { 
  Search, ChevronLeft, ArrowLeft, ArrowRight, Send, User, MessageCircle, Mic, Paperclip, X, 
  Play, Pause, Square, Users, MessageSquarePlus, CheckCheck, UserPlus, 
  CirclePlus, LoaderCircle, Trash2, Edit2, Info, Plus, UserMinus,
  Reply, Forward, Copy, Check, Lock, Calendar, AlertCircle, Repeat,
  FileText, Download, Image, ChevronDown, Clock, Maximize2,
  Phone, Video, PhoneOff, PhoneMissed, MicOff, VideoOff, Camera, ArrowDownLeft, ArrowUpRight, Volume2, VolumeX, PhoneCall, Monitor,
  Pin, PinOff, MoreVertical, Palette, RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  api, createDirectChat, createGroupChat, getChatById, getMyChats, 
  removeParticipant, addParticipants, sendMessage, editMessage, 
  getChatMessages, deleteMessage, getUserDetails,
  getStoredAppNamesList, updateGroupChat, deleteChat,
  sendTypingStatus, joinChatRoom, getAttachmentFilePointer,
  startCall, endCall, getCallLogs, acceptCall, rejectCall,
  getLiveCallParticipants, LiveKitParticipantDto,
  getServerTime, parseServerDate, extractServerMessageData
} from '../utils/api';
import { getCurrentDeviceCallSessionIds } from '../utils/deviceInfo';
import { ConnectionState, DisconnectReason, Room, Track } from 'livekit-client';
import {
  buildStreamFromParticipant,
  connectLiveKitCallRoom,
  disconnectLiveKitRoom,
  ensureLiveKitLocalTracks,
  getParticipantMediaState,
  getStablePersonIdForIdentity,
  logLK,
  MappedLiveKitParticipant,
  parseIdentityToPersonId,
  parsePersonIdFromMetadata,
  requestCallMediaPermissions,
  selectParticipantPrimaryTracks,
  switchLiveKitCamera,
  tryStartRoomAudio,
} from '../utils/livekitCall';
import { LiveKitTrackVideo, useRemoteVoiceModulationBars } from '../components/LiveKitMedia';
import {
  GroupAudioCallView,
  GroupCallParticipantTileData,
  GroupVideoCallView,
} from '../components/GroupCallGrid';
import { AuthImage, AuthVideo, useAuthFile } from '../components/AuthMedia';
import { WhatsAppVideoPlayer } from '../components/WhatsAppVideoPlayer';
import { WhatsAppVoiceNote } from '../components/WhatsAppVoiceNote';
import { WhatsAppAttachmentSheet } from '../components/WhatsAppAttachmentSheet';
import { WhatsAppCameraModal } from '../components/WhatsAppCameraModal';
import { LinkPreviewCard, extractFirstUrl, extractAllUrls, isOnlyLinksText } from '../components/LinkPreviewCard';
import {
  WhatsAppLockedRecordingPanel,
  WhatsAppSlideCancelBar,
  WhatsAppLockPill,
  WhatsAppSendIcon,
} from '../components/WhatsAppVoiceRecorderBar';
import { FileTypeDisplay } from '../components/FileTypeDisplay';
import { ChatInfoOverlay } from '../components/ChatInfoOverlay';
import { ChatThemeEditor } from '../components/ChatThemeEditor';
import { WhatsAppPinIcon } from '../components/WhatsAppPinIcon';
import {
  DOODLE_BG_DATA_URL,
  computeEffectiveLastReadTime,
  getContrastTextColor,
  getGlobalChatTheme,
  getPinnedChatIds,
  getPresavedWallpaperById,
  getWallpaperImage,
  isColorLight,
  resolveChatTheme,
  setChatLastRead,
  togglePinChat,
} from '../utils/chatPreferences';
import { useKeyboard } from '../context/KeyboardContext';
import {
  fetchAuthenticatedFile,
  downloadAuthenticatedFile,
  setActiveMediaScope,
  FilePriority
} from '../utils/fileLoader';
import { MessageType } from '../types/chat';
import { saveData, getData, getAllData, STORES, clearStore } from '../utils/db';
import {
  enqueueFailedMessage,
  getQueuedMessages,
  getQueuedMessagesForChat,
  queuedMessageToDisplay,
  removeQueuedMessage,
  QueuedOutgoingMessage,
} from '../utils/chatOutbox';
import {
  homeSecurityHubConnection,
  startHomeSecurityHub,
  hasJoinedSignalRChat,
  joinSignalRChatOnce,
  markChatUnjoined,
  shouldCallJoinChatRest,
  unmarkJoinChatRest,
} from '../utils/signalr';
import { 
  playNotificationSound, pauseAllAudio, setCurrentlyPlaying,
  startRinging, stopRinging, startOutgoingRingback, stopOutgoingRingback,
  startReconnectingSound, stopReconnectingSound,
  playCallConnectSound, playCallDisconnectSound
} from '../utils/audio';
import Cropper from 'react-easy-crop';
import { triggerHaptic } from '../utils/haptics';

// Helper to convert cropped image
const getCroppedImg = (imageSrc: string, pixelCrop: any): Promise<File> => {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.src = imageSrc;
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = pixelCrop.width;
      canvas.height = pixelCrop.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject('No context');
      
      ctx.drawImage(
        image,
        pixelCrop.x,
        pixelCrop.y,
        pixelCrop.width,
        pixelCrop.height,
        0,
        0,
        pixelCrop.width,
        pixelCrop.height
      );
      
      canvas.toBlob((blob) => {
        if (!blob) return reject('Canvas is empty');
        const file = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
        resolve(file);
      }, 'image/jpeg');
    };
  });
};

function VoicePlayer({
  mediaUrl,
  duration,
  scope,
  isMe = false,
  isLightBg = true,
  avatarUrl,
  senderInitials,
  playedKey,
}: {
  mediaUrl?: string;
  duration?: number;
  scope?: string;
  isMe?: boolean;
  isLightBg?: boolean;
  avatarUrl?: string;
  senderInitials?: string;
  playedKey?: string;
}) {
  return (
    <WhatsAppVoiceNote
      mediaUrl={mediaUrl}
      duration={duration}
      scope={scope}
      isMe={isMe}
      isLightBg={isLightBg}
      avatarUrl={avatarUrl}
      senderInitials={senderInitials}
      playedKey={playedKey}
    />
  );
}


const getDescriptiveLastMessage = (msg: any): string => {
  if (!msg) return "";
  const rawContent = String(msg.content ?? msg.Content ?? msg.text ?? "").trim();
  const attachments = Array.isArray(msg.attachments)
    ? msg.attachments
    : (Array.isArray(msg.Attachments) ? msg.Attachments : []);

  const rawType = msg.type !== undefined ? msg.type : msg.Type;
  const normType = typeof rawType === 'string' ? rawType.toLowerCase() : rawType;
  const isVoiceType = normType === 'audio' || normType === MessageType.Audio;
  const isImgType = normType === 'image' || normType === MessageType.Image;
  const isVidType = normType === 'video' || normType === MessageType.Video;
  const isFileType = normType === 'file' || normType === MessageType.File;

  const isPlaceholderCaption =
    !rawContent ||
    rawContent.toLowerCase() === 'voice note' ||
    rawContent === '📷 Image' ||
    rawContent === '🎥 Video' ||
    rawContent === '🎤 Voice Note' ||
    rawContent === '📎 File' ||
    rawContent === '📎 Attachment';

  if (attachments.length === 0) {
    const fallbackCount = Number(
      msg.attachmentsCount ?? msg.AttachmentsCount ?? msg.mediaCount ?? msg.MediaCount ?? 0
    ) || 1;
    if (isImgType) {
      const summary = `📷 ${fallbackCount} image${fallbackCount === 1 ? '' : 's'}`;
      return !isPlaceholderCaption ? `${summary} · ${rawContent}` : summary;
    }
    if (isVidType) {
      const summary = `🎥 ${fallbackCount} video${fallbackCount === 1 ? '' : 's'}`;
      return !isPlaceholderCaption ? `${summary} · ${rawContent}` : summary;
    }
    if (isVoiceType) {
      return !isPlaceholderCaption ? `🎤 Voice Note · ${rawContent}` : "🎤 Voice Note";
    }
    if (rawContent) return rawContent;
    if (isFileType) return "📎 1 file";
    return "No messages yet";
  }

  let imgCount = 0;
  let vidCount = 0;
  let audCount = 0;
  let fileCount = 0;
  let firstFileName = "";

  attachments.forEach((att: any) => {
    const attType = att?.type !== undefined ? att.type : att?.Type;
    const normAttType = typeof attType === 'string' ? attType.toLowerCase() : attType;
    const contentType = String(att?.contentType || att?.ContentType || "").toLowerCase();
    const fileName = String(att?.fileName || att?.FileName || att?.name || "");
    const fileNameLower = fileName.toLowerCase();

    const isImg =
      normAttType === MessageType.Image ||
      normAttType === 'image' ||
      contentType.includes('image') ||
      /\.(jpg|jpeg|png|gif|webp|svg|bmp|heic|heif|avif)$/.test(fileNameLower);
    const isVid =
      normAttType === MessageType.Video ||
      normAttType === 'video' ||
      contentType.includes('video') ||
      /\.(mp4|webm|ogg|mov|avi|mkv|m4v|3gp)$/.test(fileNameLower);
    const isAud =
      normAttType === MessageType.Audio ||
      normAttType === 'audio' ||
      contentType.includes('audio') ||
      /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/.test(fileNameLower);

    if (isImg) {
      imgCount++;
    } else if (isVid) {
      vidCount++;
    } else if (isAud) {
      audCount++;
    } else {
      fileCount++;
      if (!firstFileName && fileName) {
        firstFileName = fileName;
      }
    }
  });

  const parts: string[] = [];
  if (imgCount > 0) {
    parts.push(`📷 ${imgCount} image${imgCount === 1 ? '' : 's'}`);
  }
  if (vidCount > 0) {
    parts.push(`🎥 ${vidCount} video${vidCount === 1 ? '' : 's'}`);
  }
  if (audCount > 0) {
    parts.push(audCount === 1 ? "🎤 Voice Note" : `🎤 ${audCount} voice notes`);
  }
  if (fileCount > 0) {
    if (parts.length === 0 && fileCount === 1 && firstFileName) {
      parts.push(`📎 ${firstFileName}`);
    } else {
      parts.push(`📎 ${fileCount} file${fileCount === 1 ? '' : 's'}`);
    }
  }

  const summary = parts.length > 0
    ? parts.join(', ')
    : `📎 ${attachments.length} file${attachments.length === 1 ? '' : 's'}`;

  return !isPlaceholderCaption ? `${summary} · ${rawContent}` : summary;
};

const formatLastMessageTime = (dateInput?: string | Date | number, fallbackTime?: string): string => {
  if (!dateInput) return fallbackTime || "Just now";
  const date = parseServerDate(dateInput);
  if (isNaN(date.getTime())) return fallbackTime || "Just now";

  const now = getServerTime();
  const diffMs = now.getTime() - date.getTime();
  const hours24 = 24 * 60 * 60 * 1000;

  if (diffMs > hours24) {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } else {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
};

const getPartitionLabel = (dateInput?: string | Date | number): string => {
  if (!dateInput) return "Today";
  const date = parseServerDate(dateInput);
  if (isNaN(date.getTime())) return "Today";

  const now = getServerTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7 && diffDays > 0) {
    return date.toLocaleDateString('en-US', { weekday: 'long' });
  }
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
};

function AudioAttachmentPlayer({
  mediaUrl,
  fileName,
  fileSize,
  isMe = false,
  isLightBg = true,
  avatarUrl,
  senderInitials,
  playedKey,
  scope,
}: {
  mediaUrl?: string;
  fileName?: string;
  fileSize?: number;
  isMe?: boolean;
  isLightBg?: boolean;
  avatarUrl?: string;
  senderInitials?: string;
  playedKey?: string;
  scope?: string;
}) {
  void fileSize;
  return (
    <WhatsAppVoiceNote
      mediaUrl={mediaUrl}
      fileName={fileName}
      isMe={isMe}
      isLightBg={isLightBg}
      avatarUrl={avatarUrl}
      senderInitials={senderInitials}
      playedKey={playedKey}
      scope={scope}
    />
  );
}


function VideoPlayerOverlay({ mediaUrl, onClose }: { mediaUrl: string; onClose: () => void }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!videoRef.current) return;
    const video = videoRef.current;

    const handleLoadedMetadata = () => {
      if (video.duration && !isNaN(video.duration) && isFinite(video.duration)) {
        setDuration(video.duration);
      }
    };

    const handleTimeUpdate = () => {
      setCurrentTime(video.currentTime);
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('ended', handleEnded);

    if (video.readyState >= 1) {
      setDuration(video.duration);
    }

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('ended', handleEnded);
    };
  }, [mediaUrl]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.playbackRate = playbackRate;
      videoRef.current.play().then(() => {
        setIsPlaying(true);
      }).catch(err => {
        console.error("Video play failed:", err);
      });
    }
  };

  const toggleSpeed = () => {
    const nextSpeed = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextSpeed);
    if (videoRef.current) videoRef.current.playbackRate = nextSpeed;
  };

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!videoRef.current || !progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const width = rect.width;
    const clickPercent = Math.max(0, Math.min(1, clickX / width));
    const newTime = clickPercent * duration;
    videoRef.current.currentTime = newTime;
    setCurrentTime(newTime);
  };

  const formatTime = (timeSecs: number) => {
    if (isNaN(timeSecs) || !isFinite(timeSecs)) return "0:00";
    const mins = Math.floor(timeSecs / 60);
    const secs = Math.floor(timeSecs % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className="fixed inset-0 z-[100] bg-black/90 flex flex-col items-center justify-center p-4">
      <button onClick={onClose} className="absolute top-4 right-4 text-white p-2 z-[101]">
        <X size={32} />
      </button>

      <div className="relative w-full max-w-4xl flex flex-col items-center group">
        <video 
          ref={videoRef}
          src={mediaUrl || undefined} 
          className="max-w-full max-h-[80vh] rounded-lg shadow-2xl cursor-pointer" 
          onClick={togglePlay}
          playsInline
        />

        {/* Video Controls Overlay */}
        <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-b-lg flex flex-col gap-2">
          
          <div 
            ref={progressBarRef}
            onClick={handleProgressClick}
            className="w-full h-1.5 bg-white/30 rounded-full overflow-hidden cursor-pointer relative"
          >
            <div 
              className="h-full bg-emerald-500 rounded-full transition-all duration-75"
              style={{ width: `${progressPercent}%` }}
            />
            {/* Thumb */}
            <div 
              className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-emerald-500 rounded-full shadow-sm -ml-1.5"
              style={{ left: `${progressPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-white mt-1">
            <div className="flex items-center gap-4">
              <button onClick={togglePlay} className="hover:text-emerald-400 transition-colors">
                {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
              </button>
              <div className="text-xs font-mono font-medium opacity-90">
                {formatTime(currentTime)} / {formatTime(duration)}
              </div>
            </div>

            <button 
              onClick={toggleSpeed}
              className="px-2 py-1 bg-white/10 hover:bg-white/20 rounded text-xs font-bold transition-all"
            >
              {playbackRate}x
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AudioRecordingVisualizerProps {
  stream: MediaStream | null;
  isRecording: boolean;
}

function AudioRecordingVisualizer({ stream, isRecording }: AudioRecordingVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!stream || !isRecording) return;

    let audioCtx: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;
    let animationId: number;

    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      audioCtx = new AudioContextClass();
      source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      
      analyser.fftSize = 64; 
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      
      source.connect(analyser);

      const updateWaveform = () => {
        if (!analyser || !containerRef.current) return;
        analyser.getByteFrequencyData(dataArray);

        const bars = containerRef.current.children;
        const len = Math.min(bars.length, bufferLength);
        
        for (let i = 0; i < len; i++) {
          const bar = bars[i] as HTMLDivElement;
          if (bar) {
            const value = dataArray[i];
            const height = Math.max(4, (value / 255) * 24);
            bar.style.height = `${height}px`;
          }
        }

        animationId = requestAnimationFrame(updateWaveform);
      };

      updateWaveform();
    } catch (e) {
      console.warn("Web Audio API not supported or failed to initialize:", e);
    }

    return () => {
      if (animationId) cancelAnimationFrame(animationId);
      if (source) source.disconnect();
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
    };
  }, [stream, isRecording]);

  return (
    <div ref={containerRef} className="flex gap-0.5 items-center h-6 px-1.5 bg-red-100/50 dark:bg-red-950/20 rounded-full border border-red-200/50 dark:border-red-900/30">
      {[...Array(14)].map((_, i) => (
        <div 
          key={i} 
          className="w-[2.5px] bg-red-500 rounded-full transition-all duration-75"
          style={{ height: '4px' }}
        />
      ))}
    </div>
  );
}

type ChatRoom = {
  id: string;
  name: string;
  lastMessage: string;
  time: string;
  unread: number;
  isGroup: boolean;
  description?: string;
  participants: any[];
  imageUrl?: string;
  lastMessageSenderId?: number;
  lastMessageSentAt?: string;
};

export default function Chats({ 
  onChatActive, 
  onRefreshPage, 
  isViewActive = true, 
  onNavigateToChats,
  callBannerContainer,
}: { 
  onChatActive: (isActive: boolean) => void; 
  onRefreshPage?: () => void; 
  isViewActive?: boolean; 
  onNavigateToChats?: () => void; 
  callBannerContainer?: HTMLElement | null;
}) {
  const hasFetchedCallLogsRef = useRef<boolean>(Boolean((window as any).__callLogsFetchedOnce));
  const [localChatList, setLocalChatList] = useState<ChatRoom[]>([]);
  useEffect(() => {
    if (localChatList.length > 0) {
      (window as any).__cachedChats = localChatList;
    }
  }, [localChatList]);
  const [activeChat, setActiveChat] = useState<ChatRoom | null>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const signalRMsgIdsRef = useRef<Set<string>>(new Set());
  const [messageText, setMessageText] = useState('');
  type ReplyPreviewMeta = {
    id: string;
    text: string;
    senderName?: string;
    mediaKind?: 'image' | 'video' | 'audio' | 'file';
    thumbUrl?: string;
    fileName?: string;
    videoFileName?: string;
    contentType?: string;
  };
  const [replyTo, setReplyTo] = useState<ReplyPreviewMeta | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);

  const buildReplyPreview = (m: any, senderNameOverride?: string, idOverride?: string): ReplyPreviewMeta => {
    const id = idOverride ?? String(m?.id ?? m?.Id ?? '0');
    const senderName = senderNameOverride ?? (m?.isMe ? 'You' : (m?.senderName || m?.SenderName));
    if (!m) {
      return { id, text: 'Referenced Message', senderName };
    }

    const rawText = String(m.text ?? m.content ?? m.Content ?? '').trim();
    const attachments: any[] = Array.isArray(m.attachments || m.Attachments) ? (m.attachments || m.Attachments) : [];
    const firstAtt = attachments[0];

    if (firstAtt) {
      const attName = firstAtt.fileName || firstAtt.FileName || 'Document';
      const cType = String(firstAtt.contentType || firstAtt.ContentType || '').toLowerCase();
      const typeVal = firstAtt.type !== undefined ? firstAtt.type : firstAtt.Type;
      const pointer = getAttachmentFilePointer(firstAtt) || m.mediaUrl;

      const isAud = cType.includes('audio') ||
        typeVal === MessageType.Audio ||
        typeVal === 'Audio' ||
        typeVal === 2 ||
        (!cType.includes('video') && typeVal !== MessageType.Video && Boolean(attName.toLowerCase().match(/\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/)));

      const isImg = !isAud && (
        cType.includes('image') ||
        typeVal === MessageType.Image ||
        typeVal === 'Image' ||
        typeVal === 1 ||
        Boolean(attName.toLowerCase().match(/\.(jpg|jpeg|png|gif|webp|svg|bmp)$/)));

      const isVid = !isAud && !isImg && (
        cType.includes('video') ||
        typeVal === MessageType.Video ||
        typeVal === 'Video' ||
        typeVal === 3 ||
        Boolean(attName.toLowerCase().match(/\.(mp4|m4v|webm|mov|avi|mkv)$/)));

      if (isImg) {
        return {
          id,
          senderName,
          mediaKind: 'image',
          thumbUrl: pointer || undefined,
          text: rawText || 'Photo',
          contentType: cType || undefined,
        };
      }
      if (isVid) {
        return {
          id,
          senderName,
          mediaKind: 'video',
          thumbUrl: pointer || undefined,
          videoFileName: attName || undefined,
          text: rawText || 'Video',
          contentType: cType || undefined,
        };
      }
      if (isAud) {
        return {
          id,
          senderName,
          mediaKind: 'audio',
          text: rawText || 'Voice message',
          contentType: cType || undefined,
        };
      }
      return {
        id,
        senderName,
        mediaKind: 'file',
        fileName: attName,
        text: rawText || attName,
        contentType: cType || undefined,
      };
    }

    if (m.type === 'image' || m.type === MessageType.Image) {
      return {
        id,
        senderName,
        mediaKind: 'image',
        thumbUrl: m.mediaUrl || undefined,
        text: rawText || 'Photo',
      };
    }
    if (m.type === 'video' || m.type === MessageType.Video) {
      return {
        id,
        senderName,
        mediaKind: 'video',
        thumbUrl: m.mediaUrl || undefined,
        text: rawText || 'Video',
      };
    }
    if (m.type === 'audio' || m.type === MessageType.Audio) {
      return {
        id,
        senderName,
        mediaKind: 'audio',
        text: rawText || 'Voice message',
      };
    }

    return {
      id,
      senderName,
      text: rawText || 'Referenced Message',
    };
  };

  const renderMessageTextWithLinks = (text: string, isLightBg: boolean): React.ReactNode => {
    if (!text) return null;
    const urlPattern =
      /((?:https?:\/\/|www\.)[^\s<>"']+|(?:\b[a-zA-Z0-9-]+\.)+(?:com|org|net|io|co|uk|us|edu|gov|dev|app|ai|me|tv|info|biz|gg|ly|ms|xyz|ca|de|fr|jp|in|au|ng)(?:\/[^\s<>"']*)?)/gi;

    const nodes: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let keyIdx = 0;

    while ((match = urlPattern.exec(text)) !== null) {
      const startIdx = match.index;
      let rawUrl = match[0];

      // Avoid matching decimal-like segments immediately preceded by alphanumeric/dot
      if (startIdx > 0 && /[a-zA-Z0-9@.]/.test(text[startIdx - 1]) && !/^https?:\/\//i.test(rawUrl)) {
        continue;
      }

      if (startIdx > lastIndex) {
        nodes.push(text.slice(lastIndex, startIdx));
      }

      // Trim trailing sentence punctuation unless parentheses are balanced inside the URL
      let trailing = '';
      while (rawUrl.length > 0 && /[.,!?;:'"\]]$/.test(rawUrl)) {
        trailing = rawUrl.slice(-1) + trailing;
        rawUrl = rawUrl.slice(0, -1);
      }
      while (rawUrl.endsWith(')') && (rawUrl.match(/\(/g)?.length || 0) < (rawUrl.match(/\)/g)?.length || 0)) {
        trailing = ')' + trailing;
        rawUrl = rawUrl.slice(0, -1);
      }

      if (rawUrl) {
        const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
        nodes.push(
          <a
            key={`msg-link-${keyIdx++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            style={{ color: isLightBg ? '#027EB5' : '#BAE6FD' }}
            className="underline underline-offset-2 font-medium break-all hover:opacity-80 cursor-pointer"
          >
            {rawUrl}
          </a>
        );
      }
      if (trailing) {
        nodes.push(trailing);
      }

      lastIndex = startIdx + match[0].length;
    }

    if (lastIndex < text.length) {
      nodes.push(text.slice(lastIndex));
    }

    return nodes.length > 0 ? nodes : text;
  };

  const renderReplyPreviewBody = (
    meta: ReplyPreviewMeta,
    variant: 'outgoing' | 'incoming' | 'composer',
    scope?: string,
    bubbleIsLight = false,
    useBubbleTheme = false
  ) => {
    const followsBubble = variant === 'outgoing' || useBubbleTheme;
    const textClass = followsBubble
      ? bubbleIsLight
        ? 'text-[#111B21]/80'
        : 'text-white/85'
      : 'text-[#54656F] dark:text-[#8696A0]';
    const iconClass = followsBubble
      ? bubbleIsLight
        ? 'text-[#111B21]/70 shrink-0'
        : 'text-white/80 shrink-0'
      : 'text-[#54656F] dark:text-[#8696A0] shrink-0';
    const senderNameClass = followsBubble
      ? bubbleIsLight
        ? 'text-[#111B21]'
        : 'text-white'
      : 'text-[#111B21] dark:text-[#E9EDEF]';

    const showThumb = (meta.mediaKind === 'image' || meta.mediaKind === 'video') && Boolean(meta.thumbUrl);

    return (
      <div className="flex items-center justify-between gap-2.5 min-w-0 w-full">
        <div className="min-w-0 flex-1">
          {meta.senderName && (
            <span className={`block text-[10.5px] font-bold mb-0.5 truncate ${senderNameClass}`}>
              {variant === 'composer' ? `Replying to ${meta.senderName}` : meta.senderName}
            </span>
          )}
          <div className={`flex items-center gap-1.5 text-[11.5px] min-w-0 ${textClass}`}>
            {meta.mediaKind === 'image' && <Image size={12} className={iconClass} />}
            {meta.mediaKind === 'video' && <Video size={12} className={iconClass} />}
            {meta.mediaKind === 'audio' && <Mic size={12} className={iconClass} />}
            {meta.mediaKind === 'file' && <FileText size={13} className={iconClass} />}
            <span className="truncate font-normal">
              {meta.mediaKind === 'file'
                ? (meta.fileName || meta.text || 'Document')
                : meta.mediaKind === 'image'
                ? (meta.text && meta.text !== 'Photo' ? meta.text : 'Photo')
                : meta.mediaKind === 'video'
                ? (meta.text && meta.text !== 'Video' ? meta.text : 'Video')
                : meta.mediaKind === 'audio'
                ? 'Voice message'
                : meta.text}
            </span>
          </div>
          {meta.mediaKind === 'file' && meta.text && meta.fileName && meta.text !== meta.fileName && (
            <p className={`truncate text-[10.5px] mt-0.5 opacity-80 ${textClass}`}>{meta.text}</p>
          )}
        </div>

        {showThumb && (
          <div className="relative w-11 h-11 rounded-md overflow-hidden shrink-0 bg-black/15 border border-black/10">
            {meta.mediaKind === 'image' ? (
              <AuthImage
                src={meta.thumbUrl!}
                priority={FilePriority.CHAT_IMAGE}
                scope={scope}
                alt="Photo preview"
                className="w-full h-full object-cover"
                fallback={
                  <div className="w-full h-full flex items-center justify-center bg-black/10">
                    <Image size={16} className={iconClass} />
                  </div>
                }
              />
            ) : (
              <>
                <AuthVideo
                  src={meta.thumbUrl!}
                  fileName={meta.videoFileName}
                  contentType={meta.contentType}
                  priority={FilePriority.CHAT_AUDIO_VIDEO}
                  scope={scope}
                  controls={false}
                  compact
                  muted
                  playsInline
                  preload="auto"
                  className="w-full h-full object-cover pointer-events-none"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
                  <Play size={14} className="text-white fill-white drop-shadow" />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  };
  const [overlayMessage, setOverlayMessage] = useState<any>(null);
  const [previewItems, setPreviewItems] = useState<any[]>([]);
  const [previewIndex, setPreviewIndex] = useState<number>(0);
  const [isDownloadingPreview, setIsDownloadingPreview] = useState(false);
  const [previewDragX, setPreviewDragX] = useState(0);
  const [previewDragY, setPreviewDragY] = useState(0);
  const [isPreviewDragging, setIsPreviewDragging] = useState(false);
  const [isDismissingPreview, setIsDismissingPreview] = useState(false);
  const previewTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const previewGestureAxisRef = useRef<'x' | 'y' | null>(null);
  const previewDismissTimerRef = useRef<number | null>(null);

  const collectChatMediaGallery = () => {
    const gallery: any[] = [];
    for (const m of messages || []) {
      const atts = Array.isArray(m?.attachments) ? m.attachments : [];
      if (atts.length > 0) {
        for (const att of atts) {
          const pointer = getAttachmentFilePointer(att);
          if (!pointer) continue;
          const name = String(att.fileName || att.FileName || '').toLowerCase();
          const cType = String(att.contentType || att.ContentType || '').toLowerCase();
          const tVal = att.type !== undefined ? att.type : att.Type;
          const isImg =
            cType.includes('image') ||
            tVal === MessageType.Image ||
            tVal === 'Image' ||
            tVal === 1 ||
            Boolean(name.match(/\.(jpg|jpeg|png|gif|webp|svg|bmp)$/));
          const isVid =
            !isImg &&
            (cType.includes('video') ||
              tVal === MessageType.Video ||
              tVal === 'Video' ||
              tVal === 3 ||
              Boolean(name.match(/\.(mp4|m4v|webm|mov|avi|mkv)$/)));
          if (isImg || isVid) {
            gallery.push({
              type: isImg ? 'image' : 'video',
              mediaUrl: pointer,
              fileName: att.fileName || att.FileName || (isImg ? 'image.jpg' : 'video.mp4'),
              contentType: att.contentType || att.ContentType || '',
              fileSize: Number(att.fileSize ?? att.FileSize ?? 0) || 0,
            });
          }
        }
      } else if (m?.mediaUrl && (m.type === 'image' || m.type === 'video')) {
        gallery.push({
          type: m.type,
          mediaUrl: m.mediaUrl,
          fileName: m.type === 'image' ? 'image.jpg' : 'video.mp4',
          contentType: '',
          fileSize: 0,
        });
      }
    }
    return gallery;
  };

  const handleOpenMediaPreview = (items: any[], activeIdx: number) => {
    const formatted = items.map(item => {
      const pointer = getAttachmentFilePointer(item);
      const isImg = Boolean(item.isImg || item.type === MessageType.Image || (item.contentType && item.contentType.toLowerCase().includes('image')));
      const isVid = Boolean(!isImg && (item.isVid || item.type === MessageType.Video || (item.contentType && item.contentType.toLowerCase().includes('video'))));
      return {
        type: isImg ? 'image' : isVid ? 'video' : 'file',
        mediaUrl: pointer,
        fileName: item.fileName || item.FileName || (isImg ? 'image.jpg' : isVid ? 'video.mp4' : 'file'),
        contentType: item.contentType || item.ContentType || '',
        fileSize: Number(item.fileSize ?? item.FileSize ?? 0) || 0,
      };
    });

    const clicked = formatted[activeIdx] || formatted[0];
    if (clicked && (clicked.type === 'image' || clicked.type === 'video')) {
      const fullGallery = collectChatMediaGallery();
      if (fullGallery.length > 0) {
        const matchIdx = fullGallery.findIndex((g) => g.mediaUrl && g.mediaUrl === clicked.mediaUrl);
        if (matchIdx !== -1) {
          setPreviewDragX(0);
          setPreviewDragY(0);
          setPreviewItems(fullGallery);
          setPreviewIndex(matchIdx);
          setOverlayMessage(fullGallery[matchIdx]);
          return;
        }
      }
    }

    setPreviewDragX(0);
    setPreviewDragY(0);
    setPreviewItems(formatted);
    setPreviewIndex(activeIdx);
    setOverlayMessage(clicked);
  };

  const handleDownloadPreviewItem = async (item: any) => {
    if (!item?.mediaUrl || isDownloadingPreview) return;
    setIsDownloadingPreview(true);
    triggerHaptic('light');
    try {
      const fallbackExt = item.type === 'video' ? 'mp4' : item.type === 'image' ? 'jpg' : 'bin';
      const downloadName = item.fileName || `${item.type || 'media'}_${Date.now()}.${fallbackExt}`;
      const rawUrl = String(item.mediaUrl).trim();
      if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
        const a = document.createElement('a');
        a.href = rawUrl;
        a.download = downloadName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        await downloadAuthenticatedFile(rawUrl, downloadName);
      }
      triggerHaptic('success');
      triggerToast('Saved to device');
    } catch (err) {
      console.error('Failed to download preview media:', err);
      triggerHaptic('error');
      triggerToast('Download failed');
    } finally {
      setIsDownloadingPreview(false);
    }
  };

  useEffect(() => {
    if (!overlayMessage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOverlayMessage(null);
      } else if (e.key === 'ArrowLeft' && previewItems.length > 1 && previewIndex > 0) {
        const prevIdx = previewIndex - 1;
        setPreviewIndex(prevIdx);
        setOverlayMessage(previewItems[prevIdx]);
      } else if (e.key === 'ArrowRight' && previewItems.length > 1 && previewIndex < previewItems.length - 1) {
        const nextIdx = previewIndex + 1;
        setPreviewIndex(nextIdx);
        setOverlayMessage(previewItems[nextIdx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overlayMessage, previewItems, previewIndex]);
  const swipeTriggeredRef = useRef<boolean>(false);

  // User context
  const [currentUserId, setCurrentUserId] = useState<number>(0);
  const [onlineUsers, setOnlineUsers] = useState<Set<number>>(new Set());

  // Call States
  const [activeCall, _setActiveCall] = useState<any | null>(null);
  const [incomingCall, _setIncomingCall] = useState<any | null>(null);

  const getCurrentPersonId = () => {
    if (currentUserIdRef.current && currentUserIdRef.current > 0) {
      return Number(currentUserIdRef.current);
    }
    const u = getUserDetails();
    const resolved = Number(u?.personId || u?.PersonId || u?.id || u?.Id || 0);
    if (resolved > 0) {
      currentUserIdRef.current = resolved;
    }
    return resolved;
  };

  const ensureChatGroupJoined = async (chatId: number | string | undefined | null) => {
    const parsedId = Number(chatId);
    if (!parsedId || isNaN(parsedId)) return;
    await joinSignalRChatOnce(parsedId);
  };

  const invokeCallHub = async (methodName: 'ToggleCallItems', dto: any) => {
    const token = localStorage.getItem('auth_token') || '';
    if (!token) return;
    try {
      if (String(homeSecurityHubConnection.state) !== 'Connected') {
        await startHomeSecurityHub();
      }
      if (String(homeSecurityHubConnection.state) === 'Connected') {
        await homeSecurityHubConnection.invoke(methodName, dto, token);
      }
    } catch (err) {
      console.warn(`[SignalR] Failed to invoke ${methodName}:`, err);
    }
  };

  const invokeCallDeviceHandler = async (
    chatId: number | string | undefined | null,
    callId: number | string | undefined | null
  ) => {
    const numericCallId = Number(callId || 0);
    if (!numericCallId || numericCallId <= 0) return;
    const token = localStorage.getItem('auth_token') || '';
    if (!token) return;

    const { sessionId, browserId } = getCurrentDeviceCallSessionIds();
    const personId = getCurrentPersonId();
    const numericChatId = Number(
      chatId || activeCallRef.current?.chatId || activeCallRef.current?.ChatId || 0
    );

    const deviceCallHandler = {
      id: 0,
      sessionId,
      browserId,
      personId,
      chatId: numericChatId,
      callId: numericCallId,
    };

    try {
      if (String(homeSecurityHubConnection.state) !== 'Connected') {
        await startHomeSecurityHub();
      }
      if (String(homeSecurityHubConnection.state) === 'Connected') {
        await homeSecurityHubConnection.invoke('CallDeviceHandler', deviceCallHandler, token);
        console.log('[SignalR] Invoked CallDeviceHandler:', {
          callId: numericCallId,
          chatId: numericChatId,
          personId,
          sessionId,
          browserId,
        });
      }
    } catch (err) {
      console.warn('[SignalR] Failed to invoke CallDeviceHandler:', err);
    }
  };

  const enrichCallDto = (dto: any, existingCall?: any) => {
    if (!dto) return dto;
    const cid = dto.chatId || dto.ChatId;
    let groupName = dto.chatName || dto.ChatName || dto.groupName || dto.GroupName;
    let imageUrl = dto.imageUrl || dto.ImageUrl;

    const chatList = localChatListRef.current && localChatListRef.current.length > 0 ? localChatListRef.current : localChatList;
    const foundChat = cid ? chatList.find(c => String(c.id) === String(cid)) : null;
    let isGroup = foundChat
      ? Boolean(foundChat.isGroup || foundChat.IsGroup)
      : Boolean(dto.isGroup || dto.IsGroup || existingCall?.isGroup || existingCall?.IsGroup);

    if (foundChat) {
      if (!groupName) {
        groupName = foundChat.name || foundChat.Name;
      }
      if (!imageUrl) {
        imageUrl = foundChat.imageUrl || foundChat.ImageUrl;
      }
    }

    // Only infer group call from participant count when chat room metadata isn't available
    let incomingParticipants = dto.participants || dto.Participants || [];
    if (!foundChat && incomingParticipants.length > 2) {
      isGroup = true;
    }

    // For non-group (1-on-1) calls, strip out synthetic placeholder entries so only real chat users remain
    if (!isGroup && incomingParticipants.length > 2) {
      const chatMemberIds = new Set(
        (foundChat?.participants || foundChat?.Participants || []).map((cp: any) =>
          Number(cp.personId || cp.PersonId || cp.id || cp.Id || 0)
        )
      );
      if (chatMemberIds.size > 0) {
        const filtered = incomingParticipants.filter((p: any) =>
          chatMemberIds.has(Number(p.personId || p.PersonId || p.id || p.Id || 0))
        );
        if (filtered.length > 0) {
          incomingParticipants = filtered;
        }
      }
    }

    // If it's a group call, ensure ALL group chat participants are present in the call participants list
    let finalParticipants = [...incomingParticipants];
    
    if (isGroup && foundChat) {
      const chatParticipants = foundChat.participants || foundChat.Participants || [];
      chatParticipants.forEach((cp: any) => {
        const cpId = Number(cp.personId || cp.PersonId || cp.id || cp.Id);
        // Check if this chat participant is already in finalParticipants
        const exists = finalParticipants.some((p: any) => {
          const pId = Number(p.personId || p.PersonId || p.id || p.Id);
          return pId === cpId;
        });
        
        if (!exists) {
          // Add them as a ringing participant
          finalParticipants.push({
            personId: cpId,
            PersonId: cpId,
            status: 0, // Ringing
            Status: 0,
            isMuted: false,
            IsMuted: false,
            isCameraEnabled: true,
            IsCameraEnabled: true
          });
        }
      });
    }

    // Normalize each participant's properties while preserving existing media toggle states (isMuted/isCameraEnabled/isSharing)
    const prevParticipants = existingCall?.participants || existingCall?.Participants || [];
    finalParticipants = finalParticipants.map((p: any) => {
      const pId = p.personId || p.PersonId || p.id || p.Id;
      const status = p.status !== undefined ? p.status : (p.Status !== undefined ? p.Status : 0);
      const prevMatch = prevParticipants.find((ep: any) => Number(ep.personId || ep.PersonId || ep.id || ep.Id) === Number(pId));
      const isMutedVal = p.isMuted !== undefined ? p.isMuted : (p.IsMuted !== undefined ? p.IsMuted : (prevMatch?.isMuted ?? prevMatch?.IsMuted ?? false));
      const isCamVal = p.isCameraEnabled !== undefined ? p.isCameraEnabled : (p.IsCameraEnabled !== undefined ? p.IsCameraEnabled : (prevMatch?.isCameraEnabled ?? prevMatch?.IsCameraEnabled ?? true));
      const isShareVal = p.isSharing !== undefined ? p.isSharing : (p.IsSharing !== undefined ? p.IsSharing : (prevMatch?.isSharing ?? prevMatch?.IsSharing ?? false));
      return {
        ...prevMatch,
        ...p,
        personId: pId,
        PersonId: pId,
        id: pId,
        Id: pId,
        status,
        Status: status,
        isMuted: isMutedVal,
        IsMuted: isMutedVal,
        isCameraEnabled: isCamVal,
        IsCameraEnabled: isCamVal,
        isSharing: isShareVal,
        IsSharing: isShareVal,
      };
    });

    return {
      ...dto,
      isGroup,
      IsGroup: isGroup,
      chatName: groupName,
      ChatName: groupName,
      groupName,
      GroupName: groupName,
      imageUrl,
      ImageUrl: imageUrl,
      participants: finalParticipants,
      Participants: finalParticipants
    };
  };

  const setActiveCall = (val: any) => {
    if (typeof val === 'function') {
      _setActiveCall((prev: any) => {
        const res = enrichCallDto(val(prev), prev);
        activeCallRef.current = res;
        return res;
      });
    } else {
      const enriched = enrichCallDto(val, activeCallRef.current);
      activeCallRef.current = enriched;
      _setActiveCall(enriched);
    }
  };

  const setIncomingCall = (val: any) => {
    if (typeof val === 'function') {
      _setIncomingCall((prev: any) => {
        const res = val(prev);
        return enrichCallDto(res);
      });
    } else {
      _setIncomingCall(enrichCallDto(val));
    }
  };
  const [callState, _setCallState] = useState<'idle' | 'ringing_outgoing' | 'ringing_incoming' | 'connected' | 'disconnected'>('idle');
  const setCallState = (val: 'idle' | 'ringing_outgoing' | 'ringing_incoming' | 'connected' | 'disconnected' | ((prev: 'idle' | 'ringing_outgoing' | 'ringing_incoming' | 'connected' | 'disconnected') => 'idle' | 'ringing_outgoing' | 'ringing_incoming' | 'connected' | 'disconnected')) => {
    if (typeof val === 'function') {
      _setCallState((prev) => {
        const next = val(prev);
        callStateRef.current = next;
        return next;
      });
    } else {
      callStateRef.current = val;
      _setCallState(val);
    }
  };
  const [isMuted, _setIsMuted] = useState(false);
  const isMutedRef = useRef(false);
  const setIsMuted = (val: boolean) => {
    isMutedRef.current = val;
    _setIsMuted(val);
  };

  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isCameraEnabled, _setIsCameraEnabled] = useState(true);
  const isCameraEnabledRef = useRef(true);
  const setIsCameraEnabled = (val: boolean) => {
    isCameraEnabledRef.current = val;
    _setIsCameraEnabled(val);
  };

  const [isScreenSharing, _setIsScreenSharing] = useState(false);
  const isScreenSharingRef = useRef(false);
  const setIsScreenSharing = (val: boolean) => {
    isScreenSharingRef.current = val;
    _setIsScreenSharing(val);
  };

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [localVideoTrack, setLocalVideoTrack] = useState<Track | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<{ [personId: number]: MediaStream }>({});
  const [remoteVideoTracks, setRemoteVideoTracks] = useState<{ [personId: number]: Track | null }>({});
  const [remoteAudioTracks, setRemoteAudioTracks] = useState<{ [personId: number]: Track | null }>({});
  const [callDuration, setCallDuration] = useState(0);
  const [authVerified, setAuthVerified] = useState<boolean>(false);
  useEffect(() => {
    const isVerified = localStorage.getItem('auth_verified') === 'true';
    setAuthVerified(isVerified);
    if (!isVerified) {
      setCallLogs([]);
    }
  }, [localStorage.getItem('auth_verified')]);

  const [callLogs, setCallLogs] = useState<any[]>([]);
  const [audioAnalyserData, setAudioAnalyserData] = useState<number[]>(new Array(10).fill(20));
  const [remoteAudioLevels, setRemoteAudioLevels] = useState<{[personId: number]: number[]}>({});
  const [isCallMinimized, setIsCallMinimized] = useState(false);
  const [showCameraPermissionModal, setShowCameraPermissionModal] = useState(false);
  const [pendingCallType, setPendingCallType] = useState<number | null>(null);

  const liveKitRoomRef = useRef<Room | null>(null);
  const liveKitCallIdRef = useRef<number | null>(null);
  const liveKitSessionIdRef = useRef<number>(0);
  const liveKitConnectingRef = useRef<Promise<Room | null> | null>(null);
  const lastDisconnectPromiseRef = useRef<Promise<void> | null>(null);
  const signalRConfirmedCallIdsRef = useRef<Set<number>>(new Set());
  const endedCallIdsRef = useRef<Set<number>>(new Set());
  const otherDeviceHandledCallIdsRef = useRef<Set<number>>(new Set());
  const acceptInProgressCallIdRef = useRef<number | null>(null);
  const awaitingLiveKitStartRef = useRef<{ callId: number; enableVideo: boolean } | null>(null);
  const syncParticipantsInFlightRef = useRef<{ [callId: number]: Promise<void> | undefined }>({});
  const idleResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteAudioStreamCacheRef = useRef<{ [personId: number]: { key: string; stream: MediaStream } }>({});
  const [liveKitConnectionState, setLiveKitConnectionState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [liveKitPoorConnection, setLiveKitPoorConnection] = useState(false);
  const [liveKitRemoteMetaByPersonId, setLiveKitRemoteMetaByPersonId] = useState<{
    [personId: number]: { identity: string; name?: string };
  }>({});
  const [areCallControlsVisible, setAreCallControlsVisible] = useState(true);
  const callControlsHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('user');
  const cameraFacingModeRef = useRef<'user' | 'environment'>('user');
  const [isHoldingCameraBtn, setIsHoldingCameraBtn] = useState(false);
  const cameraLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraLongPressTriggeredRef = useRef(false);
  const [isAudioPlaybackBlocked, setIsAudioPlaybackBlocked] = useState(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRefs = useRef<{ [personId: number]: HTMLVideoElement | null }>({});
  const remoteAudioRefs = useRef<{ [personId: number]: HTMLAudioElement | null }>({});
  const callTimerRef = useRef<any>(null);
  const analyserIntervalRef = useRef<any>(null);

  const isVideoCallFlag = (callObj: any): boolean => {
    const t = callObj?.type ?? callObj?.Type;
    return Number(t) === 2 || String(t || '').toLowerCase() === 'video';
  };

  const resolveLiveKitPersonId = (
    identity: string,
    participantName?: string,
    metadata?: string
  ): number => {
    const myId = Number(currentUserIdRef.current || 0);
    const localLkIdentity = liveKitRoomRef.current?.localParticipant?.identity;
    const normalizedIdentity = String(identity || '').trim().toLowerCase();
    const normalizedName = String(participantName || '').trim().toLowerCase();
    const isGenericLabel = (val: string) =>
      !val || /^(participant|user|guest)[\s_-]*\d*$/i.test(val.trim());

    if (
      localLkIdentity &&
      normalizedIdentity &&
      normalizedIdentity === String(localLkIdentity).trim().toLowerCase() &&
      myId > 0
    ) {
      return myId;
    }

    const callParticipants = activeCallRef.current?.participants || activeCallRef.current?.Participants || [];
    const callChatId = activeCallRef.current?.chatId || activeCallRef.current?.ChatId;
    const matchingChat = callChatId
      ? localChatListRef.current.find((c) => Number(c.id) === Number(callChatId))
      : undefined;
    const chatParticipants = matchingChat?.participants || [];
    const isGroup = matchingChat
      ? Boolean(matchingChat.isGroup)
      : Boolean(activeCallRef.current?.isGroup || activeCallRef.current?.IsGroup);

    // 1. Metadata JSON personId (most authoritative if backend attaches it)
    const metaPersonId = parsePersonIdFromMetadata(metadata);
    if (metaPersonId && metaPersonId !== myId) {
      return metaPersonId;
    }

    // 2. In 1-on-1 calls, every non-local remote LiveKit participant maps directly to the single recipient
    if (!isGroup) {
      const remotePartner = callParticipants.find(
        (p: any) => Number(p.personId || p.PersonId || p.id || p.Id || 0) !== myId
      );
      const partnerId = Number(
        remotePartner?.personId || remotePartner?.PersonId || remotePartner?.id || remotePartner?.Id || 0
      );
      if (partnerId) return partnerId;

      const chatPartner = chatParticipants.find(
        (p: any) => Number(p.personId || p.PersonId || p.id || p.Id || 0) !== myId
      );
      const chatPartnerId = Number(
        chatPartner?.personId || chatPartner?.PersonId || chatPartner?.id || chatPartner?.Id || 0
      );
      if (chatPartnerId) return chatPartnerId;

      const callerId = Number(
        activeCallRef.current?.callerPersonId || activeCallRef.current?.CallerPersonId || 0
      );
      if (callerId && callerId !== myId) return callerId;
    }

    // 3. Exact identity or exact name match against call participants
    for (const p of callParticipants) {
      const pId = Number(p.personId || p.PersonId || p.id || p.Id || 0);
      if (!pId || pId === myId) continue;
      if (p.identity && normalizedIdentity && String(p.identity).trim().toLowerCase() === normalizedIdentity) {
        return pId;
      }
      const personDetails = availablePersonsRef.current.find((ap) => Number(ap.id || ap.Id) === pId);
      const pName = String(p.name || p.Name || personDetails?.name || personDetails?.Name || '')
        .trim()
        .toLowerCase();
      if (normalizedName && !isGenericLabel(normalizedName) && pName && pName === normalizedName) {
        return pId;
      }
    }

    // 4. Exact name match against chat room participants
    if (normalizedName && !isGenericLabel(normalizedName)) {
      for (const cp of chatParticipants) {
        const cpId = Number(cp.personId || cp.PersonId || cp.id || cp.Id || 0);
        if (!cpId || cpId === myId) continue;
        const personDetails = availablePersonsRef.current.find((ap) => Number(ap.id || ap.Id) === cpId);
        const cpName = String(cp.name || cp.Name || personDetails?.name || personDetails?.Name || '')
          .trim()
          .toLowerCase();
        if (cpName && cpName === normalizedName) return cpId;
      }

      // 5. Unique partial/first-name match inside call/chat roster
      const rosterCandidates = callParticipants.length > 0 ? callParticipants : chatParticipants;
      const partialMatches = rosterCandidates.filter((p: any) => {
        const pId = Number(p.personId || p.PersonId || p.id || p.Id || 0);
        if (!pId || pId === myId) return false;
        const personDetails = availablePersonsRef.current.find((ap) => Number(ap.id || ap.Id) === pId);
        const fullName = String(p.name || p.Name || personDetails?.name || personDetails?.Name || '')
          .trim()
          .toLowerCase();
        if (!fullName || isGenericLabel(fullName)) return false;
        return fullName.includes(normalizedName) || normalizedName.includes(fullName.split(/\s+/)[0]);
      });
      if (partialMatches.length === 1) {
        const mp = partialMatches[0];
        const mpId = Number(mp.personId || mp.PersonId || mp.id || mp.Id || 0);
        if (mpId) return mpId;
      }

      // 6. Exact match across all known persons
      const matchedPerson = availablePersonsRef.current.find((ap) => {
        const apName = String(ap.name || ap.Name || '').trim().toLowerCase();
        return apName && apName === normalizedName;
      });
      if (matchedPerson) {
        const apId = Number(matchedPerson.id || matchedPerson.Id || 0);
        if (apId && apId !== myId) return apId;
      }
    }

    // 7. Numeric ID embedded in identity (skipping generic labels like "Participant 1")
    if (!/^participant[\s_-]*\d+$/i.test(normalizedIdentity)) {
      const numericFromIdentity = parseIdentityToPersonId(identity);
      if (numericFromIdentity && numericFromIdentity !== myId) return numericFromIdentity;
    }

    return getStablePersonIdForIdentity(identity);
  };

  // Drive outgoing ringback sound while waiting for recipient to answer
  useEffect(() => {
    if (callState === 'ringing_outgoing') {
      startOutgoingRingback();
    } else {
      stopOutgoingRingback();
    }
    return () => {
      stopOutgoingRingback();
    };
  }, [callState]);

  // Drive WhatsApp-style soft reconnecting tone during call connection issues (all audio & video calls)
  useEffect(() => {
    const isReconn =
      liveKitConnectionState === ConnectionState.Reconnecting ||
      liveKitConnectionState === ConnectionState.SignalReconnecting;
    if (callState === 'connected' && (isReconn || liveKitPoorConnection)) {
      startReconnectingSound();
    } else {
      stopReconnectingSound();
    }
    return () => {
      stopReconnectingSound();
    };
  }, [callState, liveKitConnectionState, liveKitPoorConnection]);

  // Incoming video call live front-camera background preview
  const incomingVideoPreviewStreamRef = useRef<MediaStream | null>(null);
  const incomingVideoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const [hasIncomingVideoPreview, setHasIncomingVideoPreview] = useState(false);

  const stopIncomingVideoPreview = () => {
    const stream = incomingVideoPreviewStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      incomingVideoPreviewStreamRef.current = null;
    }
    if (incomingVideoPreviewRef.current) {
      try {
        incomingVideoPreviewRef.current.srcObject = null;
      } catch {}
    }
    setHasIncomingVideoPreview(false);
  };

  // Swipe right to Accept / swipe left to Decline state on incoming call screen
  const [incomingSwipeX, setIncomingSwipeX] = useState(0);
  const incomingSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const incomingSwipeTriggeredRef = useRef(false);

  useEffect(() => {
    if (callState !== 'ringing_incoming') {
      setIncomingSwipeX(0);
      incomingSwipeStartRef.current = null;
      incomingSwipeTriggeredRef.current = false;
    }
  }, [callState]);

  const activeCallIsVideo = activeCall ? isVideoCallFlag(activeCall) : false;
  useEffect(() => {
    const shouldShowPreview =
      callState === 'ringing_incoming' &&
      Boolean(activeCall) &&
      !isCallMinimized &&
      activeCallIsVideo;

    if (!shouldShowPreview) {
      stopIncomingVideoPreview();
      return;
    }

    let cancelled = false;
    const startPreview = async () => {
      try {
        if (!navigator?.mediaDevices?.getUserMedia) return;
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {}
          });
          return;
        }
        incomingVideoPreviewStreamRef.current = stream;
        if (incomingVideoPreviewRef.current) {
          incomingVideoPreviewRef.current.srcObject = stream;
          incomingVideoPreviewRef.current.play().catch(() => {});
        }
        setHasIncomingVideoPreview(true);
      } catch {
        setHasIncomingVideoPreview(false);
      }
    };

    void startPreview();

    return () => {
      cancelled = true;
      stopIncomingVideoPreview();
    };
  }, [callState, activeCall?.id, activeCall?.Id, isCallMinimized, activeCallIsVideo]);

  useEffect(() => {
    if (hasIncomingVideoPreview && incomingVideoPreviewRef.current && incomingVideoPreviewStreamRef.current) {
      if (incomingVideoPreviewRef.current.srcObject !== incomingVideoPreviewStreamRef.current) {
        incomingVideoPreviewRef.current.srcObject = incomingVideoPreviewStreamRef.current;
        incomingVideoPreviewRef.current.play().catch(() => {});
      }
    }
  }, [hasIncomingVideoPreview]);

  // 10-second auto-hide timer for call controls & group tile strip (all audio & video calls)
  const scheduleCallControlsAutoHide = () => {
    if (callControlsHideTimerRef.current) {
      clearTimeout(callControlsHideTimerRef.current);
      callControlsHideTimerRef.current = null;
    }
    if (callStateRef.current === 'connected') {
      callControlsHideTimerRef.current = setTimeout(() => {
        setAreCallControlsVisible(false);
        callControlsHideTimerRef.current = null;
      }, 10000);
    }
  };

  const handleCallSurfaceTap = () => {
    if (callStateRef.current !== 'connected') return;
    setAreCallControlsVisible((prev) => {
      if (!prev) {
        scheduleCallControlsAutoHide();
        return true;
      }
      // Keep visible and refresh 10s countdown when user taps active call screen
      scheduleCallControlsAutoHide();
      return true;
    });
  };

  useEffect(() => {
    if (callState === 'connected') {
      setAreCallControlsVisible(true);
      scheduleCallControlsAutoHide();
    } else {
      if (callControlsHideTimerRef.current) {
        clearTimeout(callControlsHideTimerRef.current);
        callControlsHideTimerRef.current = null;
      }
      setAreCallControlsVisible(true);
    }
    return () => {
      if (callControlsHideTimerRef.current) {
        clearTimeout(callControlsHideTimerRef.current);
        callControlsHideTimerRef.current = null;
      }
    };
  }, [callState]);


  // Compute live 1-on-1 recipient voice modulation bars from received LiveKit audio track
  const directVoiceCallChatId = activeCall?.chatId || activeCall?.ChatId;
  const directVoiceMatchingChat = directVoiceCallChatId
    ? localChatList.find((c) => Number(c.id) === Number(directVoiceCallChatId))
    : undefined;
  const isDirectVoiceCall =
    callState === 'connected' &&
    Boolean(activeCall) &&
    !(directVoiceMatchingChat ? Boolean(directVoiceMatchingChat.isGroup) : Boolean(activeCall?.isGroup || activeCall?.IsGroup));
  const directVoicePartner = isDirectVoiceCall
    ? (activeCall.participants || activeCall.Participants || []).find((p: any) => {
        const pId = Number(p.personId || p.PersonId || p.id || p.Id);
        return pId !== Number(currentUserId);
      })
    : null;
  const directVoicePartnerId = Number(
    directVoicePartner?.personId ||
      directVoicePartner?.PersonId ||
      directVoicePartner?.id ||
      directVoicePartner?.Id ||
      0
  );
  const directVoiceStream =
    (directVoicePartnerId ? remoteStreams[directVoicePartnerId] : undefined) ||
    (isDirectVoiceCall ? (Object.values(remoteStreams) as MediaStream[])[0] : undefined);
  const directVoiceTrack =
    (directVoicePartnerId ? remoteAudioTracks[directVoicePartnerId] : undefined) ||
    (isDirectVoiceCall
      ? ((Object.values(remoteAudioTracks) as Array<Track | null>).find(Boolean) ?? null)
      : null);
  const directVoiceFallbackLevels =
    (directVoicePartnerId ? remoteAudioLevels[directVoicePartnerId] : undefined) ||
    ((Object.values(remoteAudioLevels) as Array<number[] | undefined>)[0] ?? undefined);
  const isDirectVoicePartnerMuted = directVoicePartner
    ? Boolean(
        directVoicePartner.isMuted !== undefined
          ? directVoicePartner.isMuted
          : directVoicePartner.IsMuted
      )
    : false;
  const directVoiceModulationBars = useRemoteVoiceModulationBars(
    directVoiceTrack,
    directVoiceStream,
    directVoiceFallbackLevels,
    Boolean(isDirectVoiceCall && !isVideoCallFlag(activeCall)),
    isDirectVoicePartnerMuted
  );

  useEffect(() => {
    if (!isSpeakerMuted && callState === 'connected') {
      (Object.values(remoteAudioRefs.current) as Array<HTMLAudioElement | null>).forEach((el) => {
        if (el) {
          el.muted = false;
          el.play().catch(() => {});
        }
      });
    }
  }, [isSpeakerMuted, callState]);

  const formatCallDuration = (sec: number | string | any) => {
    if (sec === undefined || sec === null) return '00:00';
    let totalSecs = 0;

    if (typeof sec === 'number') {
      totalSecs = Math.floor(sec);
    } else if (typeof sec === 'string') {
      const trimmed = sec.trim();
      if (trimmed.includes(':')) {
        const parts = trimmed.split(':').map(val => parseInt(val, 10) || 0);
        if (parts.length === 3) {
          totalSecs = parts[0] * 3600 + parts[1] * 60 + parts[2];
        } else if (parts.length === 2) {
          totalSecs = parts[0] * 60 + parts[1];
        }
      } else if (/[hmshms]/.test(trimmed)) {
        const matches = trimmed.match(/(\d+(?:\.\d+)?)\s*([hms])/g);
        if (matches) {
          matches.forEach(m => {
            const numPart = m.match(/(\d+(?:\.\d+)?)/);
            const unitPart = m.match(/([hms])/);
            if (numPart && unitPart) {
              const val = Math.floor(Number(numPart[0]));
              const unit = unitPart[0];
              if (unit === 'h') totalSecs += val * 3600;
              if (unit === 'm') totalSecs += val * 60;
              if (unit === 's') totalSecs += val;
            }
          });
        }
      } else {
        totalSecs = Math.floor(Number(trimmed)) || 0;
      }
    }

    if (isNaN(totalSecs) || totalSecs < 0) totalSecs = 0;
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;

    const pad = (num: number) => String(num).padStart(2, '0');

    if (hrs > 0) {
      return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  };

  const parseDate = (val: any): Date | null => {
    if (!val) return null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed || trimmed === 'Invalid Date' || trimmed === 'null' || trimmed === 'undefined') return null;
    }
    const d = parseServerDate(val);
    return isNaN(d.getTime()) ? null : d;
  };

  const formatLogDate = (dateVal: any): string => {
    const d = parseDate(dateVal);
    if (!d) return '';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const normalizeCallLogItem = (callDto: any, fallbackActiveCall?: any) => {
    if (!callDto && !fallbackActiveCall) return null;

    const callId = callDto?.id || callDto?.Id || callDto?.callId || callDto?.CallId || fallbackActiveCall?.id || fallbackActiveCall?.Id || fallbackActiveCall?.callId || fallbackActiveCall?.CallId;
    if (!callId || Number(callId) === 0) return null;
    const numericCallId = Number(callId);
    if (isNaN(numericCallId)) return null;

    const activeObj = (activeCallRef.current && Number(activeCallRef.current.id || activeCallRef.current.Id || activeCallRef.current.callId || activeCallRef.current.CallId) === numericCallId)
      ? activeCallRef.current
      : fallbackActiveCall;

    const currentUserId = Number(currentUserIdRef.current);
    const chatId = callDto?.chatId || callDto?.ChatId || activeObj?.chatId || activeObj?.ChatId;
    const callerId = callDto?.callerPersonId || callDto?.CallerPersonId || activeObj?.callerPersonId || activeObj?.CallerPersonId;

    const incomingParticipants = (callDto?.participants && callDto.participants.length > 0)
      ? callDto.participants
      : ((callDto?.Participants && callDto.Participants.length > 0)
        ? callDto.Participants
        : (activeObj?.participants || activeObj?.Participants || []));

    if (!chatId && !callerId && (!incomingParticipants || incomingParticipants.length === 0)) {
      return null;
    }

    let matchingChat = chatId ? localChatListRef.current.find(c => String(c.id) === String(chatId)) : null;
    if (!matchingChat && callerId) {
      matchingChat = localChatListRef.current.find(c => Number(c.personId || c.PartnerId || c.partnerId) === Number(callerId));
    }

    let partnerId = (callerId && Number(callerId) !== currentUserId) ? Number(callerId) : null;
    if (!partnerId && incomingParticipants.length > 0) {
      const otherP = incomingParticipants.find((p: any) => Number(p.personId || p.PersonId || p.id || p.Id) !== currentUserId);
      if (otherP) {
        partnerId = Number(otherP.personId || otherP.PersonId || otherP.id || otherP.Id);
      }
    }
    if (!partnerId && matchingChat) {
      const otherPart = matchingChat.participants?.find((p: any) => Number(p.personId || p.PersonId || p.id || p.Id) !== currentUserId);
      if (otherPart) {
        partnerId = Number(otherPart.personId || otherPart.PersonId || otherPart.id || otherPart.Id);
      }
    }

    const partnerPerson = partnerId ? availablePersonsRef.current.find(p => Number(p.id || p.Id) === partnerId) : null;

    let chatName = callDto?.chatName || callDto?.ChatName || callDto?.groupName || callDto?.GroupName || callDto?.name || callDto?.Name || activeObj?.chatName || activeObj?.ChatName || activeObj?.groupName || activeObj?.GroupName || matchingChat?.name || matchingChat?.Name;
    if (!chatName || chatName === 'Secure Call') {
      if (partnerPerson?.name || partnerPerson?.Name) {
        chatName = partnerPerson.name || partnerPerson.Name;
      } else if (matchingChat?.name || matchingChat?.Name) {
        chatName = matchingChat.name || matchingChat.Name;
      } else {
        chatName = partnerId ? `User ${partnerId}` : (numericCallId ? `Call #${numericCallId}` : 'Unknown Call');
      }
    }

    let imageUrl = callDto?.imageUrl || callDto?.ImageUrl || callDto?.chatImage || callDto?.ChatImage || callDto?.image || callDto?.Image || activeObj?.imageUrl || activeObj?.ImageUrl || matchingChat?.imageUrl || matchingChat?.ImageUrl || partnerPerson?.imageUrl || partnerPerson?.ImageUrl || partnerPerson?.picture || partnerPerson?.Picture || '';

    const rawStatus = callDto?.status !== undefined ? callDto.status : (callDto?.Status !== undefined ? callDto.Status : (callDto?.callStatus !== undefined ? callDto.callStatus : (callDto?.CallStatus !== undefined ? callDto.CallStatus : activeObj?.status)));
    let mappedStatus = rawStatus;
    if (mappedStatus === 'Initiated' || mappedStatus === 'Ringing') mappedStatus = 0;
    else if (mappedStatus === 'Connected' || mappedStatus === 'Active') mappedStatus = 2;
    else if (mappedStatus === 'Ended') mappedStatus = 3;
    else if (mappedStatus === 'Missed') mappedStatus = 4;
    else if (mappedStatus === 'Rejected') mappedStatus = 5;

    let isMissed = callDto?.isMissed !== undefined ? callDto.isMissed : (callDto?.IsMissed !== undefined ? callDto.IsMissed : activeObj?.isMissed);
    if (isMissed === undefined) {
      isMissed = (mappedStatus === 4 || mappedStatus === 5);
    }

    let isIncoming = callDto?.isIncoming !== undefined ? callDto.isIncoming : (callDto?.IsIncoming !== undefined ? callDto.IsIncoming : activeObj?.isIncoming);
    if (isIncoming === undefined && callerId) {
      isIncoming = Number(callerId) !== currentUserId;
    }

    const callType = callDto?.type !== undefined ? callDto.type : (callDto?.Type !== undefined ? callDto.Type : (activeObj?.type !== undefined ? activeObj.type : activeObj?.Type));

    const rawStartedAt = callDto?.startedAt || callDto?.StartedAt || callDto?.createdTime || callDto?.CreatedTime || callDto?.createdAt || callDto?.CreatedAt || callDto?.timestamp || callDto?.Timestamp || callDto?.date || callDto?.Date || activeObj?.startedAt || activeObj?.StartedAt;
    const parsedStartedDate = parseDate(rawStartedAt);
    const validStartedAt = parsedStartedDate ? parsedStartedDate.toISOString() : (activeObj?.startedAt || new Date().toISOString());

    const rawAnsweredAt = callDto?.answeredAt || callDto?.AnsweredAt || activeObj?.answeredAt || activeObj?.AnsweredAt;
    const parsedAnsweredDate = parseDate(rawAnsweredAt);

    const rawEndedAt = callDto?.endedAt || callDto?.EndedAt || activeObj?.endedAt || activeObj?.EndedAt;
    const parsedEndedDate = parseDate(rawEndedAt);

    const normalizedParticipants = incomingParticipants.map((p: any) => {
      const pId = p.personId || p.PersonId || p.id || p.Id;
      const pPerson = availablePersonsRef.current.find(ap => Number(ap.id || ap.Id) === Number(pId));
      return {
        ...p,
        personId: Number(pId),
        name: p.name || p.Name || pPerson?.name || pPerson?.Name || (Number(pId) === currentUserId ? 'You' : `User ${pId}`),
        imageUrl: p.imageUrl || p.ImageUrl || pPerson?.imageUrl || pPerson?.ImageUrl || pPerson?.picture || '',
        status: p.status !== undefined ? p.status : p.Status
      };
    });

    const duration = (callDto?.duration !== undefined && callDto?.duration !== null) ? callDto.duration : (activeObj?.duration || 0);

    const result: any = {
      ...(activeObj || {}),
      ...(callDto || {}),
      id: numericCallId,
      callId: numericCallId,
      chatId: chatId ? Number(chatId) : undefined,
      callerPersonId: callerId ? Number(callerId) : undefined,
      chatName: chatName,
      imageUrl: imageUrl,
      type: callType !== undefined ? callType : 1,
      isGroup: matchingChat
        ? Boolean(matchingChat.isGroup)
        : (callDto?.isGroup !== undefined ? callDto.isGroup : (callDto?.IsGroup !== undefined ? callDto.IsGroup : (activeObj?.isGroup || false))),
      status: mappedStatus !== undefined ? mappedStatus : 0,
      startedAt: validStartedAt,
      answeredAt: parsedAnsweredDate ? parsedAnsweredDate.toISOString() : activeObj?.answeredAt,
      endedAt: parsedEndedDate ? parsedEndedDate.toISOString() : activeObj?.endedAt,
      isIncoming: isIncoming !== undefined ? isIncoming : true,
      isMissed: isMissed !== undefined ? isMissed : false,
      duration: duration,
      participants: normalizedParticipants,
    };

    if (result.status === 3) {
      if (!result.endedAt) result.endedAt = new Date().toISOString();
    } else if (result.status === 4 || result.status === 5) {
      result.isMissed = true;
      if (!result.endedAt) result.endedAt = new Date().toISOString();
    }

    if (result.answeredAt && result.endedAt && (!result.duration || result.duration === 0)) {
      const start = parseDate(result.answeredAt)?.getTime();
      const end = parseDate(result.endedAt)?.getTime();
      if (start && end && end > start) {
        result.duration = Math.floor((end - start) / 1000);
      }
    } else if (result.startedAt && result.endedAt && (!result.duration || result.duration === 0)) {
      const start = parseDate(result.startedAt)?.getTime();
      const end = parseDate(result.endedAt)?.getTime();
      if (start && end && end > start) {
        result.duration = Math.floor((end - start) / 1000);
      }
    }

    return result;
  };

  const updateCallInLogs = async (callDto: any, fallbackActiveCall?: any) => {
    if (!callDto && !fallbackActiveCall) {
      console.warn("updateCallInLogs called with no data");
      return;
    }
    const normCall = normalizeCallLogItem(callDto, fallbackActiveCall);
    if (!normCall) {
        console.warn("updateCallInLogs failed to normalize", callDto, fallbackActiveCall);
        return;
    }

    setCallLogs(prev => {
      const idx = prev.findIndex(item => Number(item.id || item.Id || item.callId || item.CallId) === Number(normCall.id));
      if (idx !== -1) {
        const next = [...prev];
        const existing = next[idx];
        const merged = {
          ...existing,
          ...normCall,
          chatName: (normCall.chatName && normCall.chatName !== 'Secure Call') ? normCall.chatName : (existing.chatName && existing.chatName !== 'Secure Call' ? existing.chatName : (normCall.chatName || 'Secure Call')),
          imageUrl: normCall.imageUrl || existing.imageUrl || '',
          participants: normCall.participants?.length ? normCall.participants : (existing.participants || [])
        };
        saveData(STORES.LOGS, merged).catch(err => console.warn("Failed to persist merged call log in IDB:", err));
        next[idx] = merged;
        return next;
      } else {
        saveData(STORES.LOGS, normCall).catch(err => console.warn("Failed to persist call log in IDB:", err));
        return [normCall, ...prev];
      }
    });
  };

  const joinCallFromLog = async (log: any) => {
    if (!log) return;
    const isMissed = log.isMissed || log.IsMissed || log.status === 4 || log.status === 'Missed' || log.status === 5 || log.status === 'Rejected';
    if (isMissed) return;
    const callId = log.id || log.Id;
    const numericCallId = Number(callId);
    if (acceptInProgressCallIdRef.current === numericCallId) return;
    acceptInProgressCallIdRef.current = numericCallId;
    try {
      triggerHaptic('medium');
      if (idleResetTimerRef.current) {
        clearTimeout(idleResetTimerRef.current);
        idleResetTimerRef.current = null;
      }
      endedCallIdsRef.current.delete(numericCallId);
      otherDeviceHandledCallIdsRef.current.delete(numericCallId);
      const callChatId = log.chatId || log.ChatId;
      const isVideoCall = isVideoCallFlag(log);
      const currentUid = getCurrentPersonId();

      await ensureChatGroupJoined(callChatId);
      
      await acceptCall(numericCallId)
        .catch((err) => console.warn("HTTP AcceptCall failed, proceeding locally:", err));

      void invokeCallDeviceHandler(callChatId, numericCallId);

      if (onNavigateToChats) {
        onNavigateToChats();
      }

      if (callChatId) {
        const matchingChat = localChatListRef.current.find(c => Number(c.id) === Number(callChatId));
        if (matchingChat) {
          setActiveChat(matchingChat);
        }
      }

      setIsMuted(false);
      setIsScreenSharing(false);
      setIsCameraEnabled(isVideoCall);
      setIncomingCall(null);

      const connectedCall = {
        ...log,
        status: 2,
        Status: 2,
        answeredAt: log.answeredAt || new Date().toISOString()
      };
      setActiveCall(connectedCall);
      setCallState('connected');
      stopRinging();
      playCallConnectSound();
      
      setCallDuration(0);
      if (callTimerRef.current) clearInterval(callTimerRef.current);
      callTimerRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);

      await requestCallMediaPermissions(isVideoCall);

      updateCallInLogs(connectedCall);

      const toggleDto = {
        callId: numericCallId,
        CallId: numericCallId,
        chatId: parseInt(callChatId),
        ChatId: parseInt(callChatId),
        personId: currentUid,
        PersonId: currentUid,
        isMuted: isMutedRef.current,
        IsMuted: isMutedRef.current,
        isCameraEnabled: isCameraEnabledRef.current,
        IsCameraEnabled: isCameraEnabledRef.current,
        isSharing: isScreenSharingRef.current,
        IsSharing: isScreenSharingRef.current
      };
      await invokeCallHub("ToggleCallItems", toggleDto);

      if (numericCallId > 0 && signalRConfirmedCallIdsRef.current.has(numericCallId)) {
        const joinedLk = await joinLiveKitForCall(connectedCall, isVideoCall);
        if (joinedLk) {
          await syncLiveKitParticipants(numericCallId);
        }
      } else if (numericCallId > 0) {
        logLK('info', 'Waiting for SignalR confirmation before joining LiveKit room', { callId: numericCallId, source: 'joinCallFromLog' });
        awaitingLiveKitStartRef.current = { callId: numericCallId, enableVideo: isVideoCall };
      }
    } catch (err) {
      console.error("Failed to join call from log", err);
    } finally {
      if (acceptInProgressCallIdRef.current === numericCallId) {
        acceptInProgressCallIdRef.current = null;
      }
    }
  };

  const checkAndSetOngoingCall = (logsList: any[]) => {
    // Disable automatic ongoing call initialization from stale fetched logs/cache
    return;
  };

  const fetchCallLogs = async (page = 1, append = false) => {
    if (!localStorage.getItem('auth_token')) return;
    if (!append && page === 1 && (hasFetchedCallLogsRef.current || (window as any).__callLogsFetchedOnce)) {
      return;
    }

    if (page === 1 && !append) {
      try {
        const cached = await getAllData(STORES.LOGS);
        if (Array.isArray(cached) && cached.length > 0) {
          const sortedCached = [...cached].sort((a: any, b: any) => {
            const tA = parseDate(a.startedAt || a.StartedAt)?.getTime() || 0;
            const tB = parseDate(b.startedAt || b.StartedAt)?.getTime() || 0;
            return tB - tA;
          });
          const normalizedCached = sortedCached.map(c => normalizeCallLogItem(c)).filter(Boolean);
          setCallLogs(normalizedCached);
          checkAndSetOngoingCall(normalizedCached);
        }
      } catch (err) {
        console.warn("Failed to load cached call logs", err);
      }
    }

    try {
      const response = await getCallLogs(page, 50);
      hasFetchedCallLogsRef.current = true;
      (window as any).__callLogsFetchedOnce = true;

      const data = response?.data ?? response?.Data ?? response ?? [];
      const dataArr = Array.isArray(data) ? data : [];

      const normalizedLogs = dataArr.map((log: any) => normalizeCallLogItem(log)).filter(Boolean);

      if (normalizedLogs.length > 0) {
        for (const log of normalizedLogs) {
          await saveData(STORES.LOGS, log).catch((e) => console.warn("Failed to save log item to IDB:", e));
        }

        setCallLogs(prev => {
          if (!append) {
            const serverIds = new Set(normalizedLogs.map((l: any) => Number(l.id || l.Id)));
            const extraLive = prev.filter((p: any) => !serverIds.has(Number(p.id || p.Id)));
            return [...extraLive, ...normalizedLogs];
          } else {
            const existingIds = new Set(prev.map((p: any) => Number(p.id || p.Id)));
            const uniqueNew = normalizedLogs.filter((l: any) => !existingIds.has(Number(l.id || l.Id)));
            return [...prev, ...uniqueNew];
          }
        });

        if (!append) {
          checkAndSetOngoingCall(normalizedLogs);
        }
      } else if (!append) {
        setCallLogs([]);
      }
    } catch (err) {
      console.error("Failed to fetch call logs", err);
    }
  };

  const cleanupRemoteParticipantMedia = (partnerId: number) => {
    logLK('info', 'Cleaning up remote participant media elements', { partnerId });
    if (remoteVideoRefs.current[partnerId]) {
      try {
        remoteVideoRefs.current[partnerId]!.pause();
        remoteVideoRefs.current[partnerId]!.srcObject = null;
      } catch (e) {}
      delete remoteVideoRefs.current[partnerId];
    }
    if (remoteAudioRefs.current[partnerId]) {
      try {
        remoteAudioRefs.current[partnerId]!.pause();
        remoteAudioRefs.current[partnerId]!.srcObject = null;
      } catch (e) {}
      delete remoteAudioRefs.current[partnerId];
    }
    delete remoteAudioStreamCacheRef.current[partnerId];
    setRemoteStreams(prev => {
      if (!prev[partnerId]) return prev;
      const copy = { ...prev };
      delete copy[partnerId];
      return copy;
    });
    setRemoteVideoTracks(prev => {
      if (!(partnerId in prev)) return prev;
      const copy = { ...prev };
      delete copy[partnerId];
      return copy;
    });
    setRemoteAudioTracks(prev => {
      if (!(partnerId in prev)) return prev;
      const copy = { ...prev };
      delete copy[partnerId];
      return copy;
    });
  };

  const mergeLiveKitParticipantsIntoCall = (
    lkList: LiveKitParticipantDto[],
    mappedRemote?: MappedLiveKitParticipant
  ) => {
    const localLkIdentity = String(liveKitRoomRef.current?.localParticipant?.identity || '').trim().toLowerCase();
    const myId = Number(currentUserIdRef.current || 0);

    setActiveCall((prev: any) => {
      if (!prev) return prev;
      const callChatId = prev.chatId || prev.ChatId;
      const matchingChat = callChatId
        ? localChatListRef.current.find((c) => Number(c.id) === Number(callChatId))
        : undefined;
      const authoritativeIsGroup = matchingChat
        ? Boolean(matchingChat.isGroup)
        : Boolean(prev.isGroup || prev.IsGroup);

      const existingList = [...(prev.participants || prev.Participants || [])];
      let changed = false;

      const upsertEntry = (
        personId: number,
        patch: {
          identity?: string;
          name?: string;
          status?: number;
          isMuted?: boolean;
          isCameraEnabled?: boolean;
          isSharing?: boolean;
        }
      ) => {
        if (!personId || personId === myId) return;
        const normalizedPatchIdentity = patch.identity ? String(patch.identity).trim().toLowerCase() : '';
        if (localLkIdentity && normalizedPatchIdentity && normalizedPatchIdentity === localLkIdentity) {
          return;
        }
        const idx = existingList.findIndex(
          (p: any) =>
            Number(p.personId || p.PersonId || p.id || p.Id) === Number(personId) ||
            (normalizedPatchIdentity &&
              p.identity &&
              String(p.identity).trim().toLowerCase() === normalizedPatchIdentity)
        );
        if (idx >= 0) {
          const cur = existingList[idx];
          const next = {
            ...cur,
            ...(patch.identity ? { identity: patch.identity } : {}),
            ...(patch.name && !cur.name && !cur.Name ? { name: patch.name, Name: patch.name } : {}),
            ...(patch.status !== undefined ? { status: patch.status, Status: patch.status } : {}),
            ...(patch.isMuted !== undefined ? { isMuted: patch.isMuted, IsMuted: patch.isMuted } : {}),
            ...(patch.isCameraEnabled !== undefined
              ? { isCameraEnabled: patch.isCameraEnabled, IsCameraEnabled: patch.isCameraEnabled }
              : {}),
            ...(patch.isSharing !== undefined ? { isSharing: patch.isSharing, IsSharing: patch.isSharing } : {}),
          };
          existingList[idx] = next;
          changed = true;
        } else if (authoritativeIsGroup) {
          const isSyntheticId = Number(personId) >= 900000 && Number(personId) < 1000000;
          const isGenericName = /^(participant|user|guest)[\s_-]*\d*$/i.test(String(patch.name || '').trim());
          const hasUnmatchedRealParticipant = existingList.some((p: any) => {
            const epId = Number(p.personId || p.PersonId || p.id || p.Id || 0);
            if (!epId || epId === myId || (epId >= 900000 && epId < 1000000)) return false;
            return !p.identity;
          });
          // Skip pushing phantom "Participant 1" / hashed rows when a real call participant awaits track correlation
          if ((isSyntheticId || isGenericName) && hasUnmatchedRealParticipant) {
            return;
          }
          // Never push extra LiveKit participant rows into a 1-on-1 call
          existingList.push({
            personId,
            PersonId: personId,
            id: personId,
            Id: personId,
            identity: patch.identity,
            name: patch.name || `User ${personId}`,
            Name: patch.name || `User ${personId}`,
            status: patch.status ?? 1,
            Status: patch.status ?? 1,
            isMuted: patch.isMuted ?? false,
            IsMuted: patch.isMuted ?? false,
            isCameraEnabled: patch.isCameraEnabled ?? true,
            IsCameraEnabled: patch.isCameraEnabled ?? true,
            isSharing: patch.isSharing ?? false,
            IsSharing: patch.isSharing ?? false,
          });
          changed = true;
        }
      };

      // In 1-on-1 calls, never merge /Live/Participants list items that create phantom cards like "Participant 1/2"
      if (authoritativeIsGroup) {
        for (const lp of lkList) {
          if (localLkIdentity && lp.identity && String(lp.identity).trim().toLowerCase() === localLkIdentity) {
            continue;
          }
          const pid = resolveLiveKitPersonId(lp.identity, lp.name);
          upsertEntry(pid, {
            identity: lp.identity,
            name: lp.name || undefined,
            status: 1,
          });
        }
      }

      if (mappedRemote) {
        const resolvedPid = mappedRemote.personId || resolveLiveKitPersonId(mappedRemote.identity, mappedRemote.name);
        upsertEntry(resolvedPid, {
          identity: mappedRemote.identity,
          name: mappedRemote.name,
          status: 1,
          isMuted: mappedRemote.isMuted,
          isCameraEnabled: mappedRemote.isCameraEnabled,
          isSharing: mappedRemote.isSharing,
        });
      }

      if (!changed) return prev;
      return {
        ...prev,
        isGroup: authoritativeIsGroup,
        IsGroup: authoritativeIsGroup,
        participants: existingList,
        Participants: existingList,
      };
    });
  };

  const mergeIncomingCallState = (prev: any, incoming: any) => {
    if (!incoming) return prev;
    if (!prev) return incoming;
    const prevId = Number(prev.id || prev.Id || 0);
    const incId = Number(incoming.id || incoming.Id || 0);
    if (prevId && incId && prevId !== incId) return incoming;

    const prevList = prev.participants || prev.Participants || [];
    const incList = incoming.participants || incoming.Participants || [];
    if (incList.length === 0) {
      return { ...prev, ...incoming, participants: prevList, Participants: prevList };
    }

    const mergedParticipants = incList.map((incP: any) => {
      const pId = Number(incP.personId || incP.PersonId || incP.id || incP.Id);
      const existing = prevList.find(
        (ep: any) => Number(ep.personId || ep.PersonId || ep.id || ep.Id) === pId
      );
      if (!existing) return incP;
      const room = liveKitRoomRef.current;
      let lkLive: { isMuted: boolean; isCameraEnabled: boolean; isSharing: boolean } | null = null;
      if (room && room.state === ConnectionState.Connected) {
        room.remoteParticipants.forEach((rp) => {
          if (rp.identity && rp.identity === room.localParticipant.identity) return;
          if (resolveLiveKitPersonId(rp.identity, rp.name) === pId) {
            const st = getParticipantMediaState(rp);
            lkLive = {
              isMuted: st.isMuted,
              isCameraEnabled: st.isCameraEnabled,
              isSharing: st.isSharing,
            };
          }
        });
      }
      return {
        ...existing,
        ...incP,
        identity: existing.identity || incP.identity,
        ...(lkLive
          ? {
              isMuted: (lkLive as any).isMuted,
              IsMuted: (lkLive as any).isMuted,
              isCameraEnabled: (lkLive as any).isCameraEnabled,
              IsCameraEnabled: (lkLive as any).isCameraEnabled,
              isSharing: (lkLive as any).isSharing,
              IsSharing: (lkLive as any).isSharing,
            }
          : existing.isMuted !== undefined || existing.isCameraEnabled !== undefined
          ? {
              isMuted: existing.isMuted,
              IsMuted: existing.IsMuted ?? existing.isMuted,
              isCameraEnabled: existing.isCameraEnabled,
              IsCameraEnabled: existing.IsCameraEnabled ?? existing.isCameraEnabled,
              isSharing: existing.isSharing,
              IsSharing: existing.IsSharing ?? existing.isSharing,
            }
          : {}),
      };
    });

    // Preserve any LiveKit-discovered participant not yet in the DTO
    prevList.forEach((ep: any) => {
      const eId = Number(ep.personId || ep.PersonId || ep.id || ep.Id);
      if (!mergedParticipants.some((mp: any) => Number(mp.personId || mp.PersonId || mp.id || mp.Id) === eId)) {
        mergedParticipants.push(ep);
      }
    });

    return {
      ...prev,
      ...incoming,
      participants: mergedParticipants,
      Participants: mergedParticipants,
    };
  };

  const markCallConfirmedBySignalR = (callDto: any, allowTriggerLiveKit = true) => {
    const confirmedId = Number(callDto?.id || callDto?.Id || 0);
    if (!confirmedId || confirmedId <= 0) return;
    if (endedCallIdsRef.current.has(confirmedId) || otherDeviceHandledCallIdsRef.current.has(confirmedId)) {
      logLK('info', 'Ignoring SignalR confirmation for ended or other-device callId', { callId: confirmedId });
      return;
    }
    signalRConfirmedCallIdsRef.current.add(confirmedId);
    logLK('info', 'SignalR confirmed callId', { callId: confirmedId, allowTriggerLiveKit });

    const waiting = awaitingLiveKitStartRef.current;
    if (
      allowTriggerLiveKit &&
      waiting &&
      waiting.callId === confirmedId &&
      acceptInProgressCallIdRef.current !== confirmedId
    ) {
      awaitingLiveKitStartRef.current = null;
      const enableVideo = waiting.enableVideo;
      logLK('info', 'Triggering deferred LiveKit join after SignalR confirmation', {
        callId: confirmedId,
        enableVideo,
      });
      void joinLiveKitForCall(callDto, enableVideo);
    }
  };

  const syncLiveKitParticipants = async (callId: number) => {
    if (!callId || callId <= 0) return;
    if (!signalRConfirmedCallIdsRef.current.has(callId)) {
      console.log(`[LiveKit] Skipping Live/Participants until SignalR confirms callId=${callId}`);
      return;
    }
    const existingSync = syncParticipantsInFlightRef.current[callId];
    if (existingSync) {
      return existingSync;
    }
    const syncTask = (async () => {
      try {
        const list = await getLiveCallParticipants(callId);
        if (list.length > 0) {
          mergeLiveKitParticipantsIntoCall(list);
        }
        const room = liveKitRoomRef.current;
        if (room) {
          room.remoteParticipants.forEach((remote) => {
            if (remote.identity && remote.identity === room.localParticipant.identity) return;
            const pid = resolveLiveKitPersonId(remote.identity, remote.name);
            const { videoTrack, audioTrack } = selectParticipantPrimaryTracks(remote);
            setRemoteVideoTracks((prev) =>
              prev[pid] === videoTrack ? prev : { ...prev, [pid]: videoTrack }
            );
            setRemoteAudioTracks((prev) =>
              prev[pid] === audioTrack ? prev : { ...prev, [pid]: audioTrack }
            );
            const stream = buildStreamFromParticipant(remote);
            if (stream) {
              setRemoteStreams((prev) => {
                const existing = prev[pid];
                const existingKey = existing
                  ? existing.getTracks().map((t) => t.id).sort().join(',')
                  : '';
                const nextKey = stream.getTracks().map((t) => t.id).sort().join(',');
                if (existing && existingKey === nextKey) return prev;
                return { ...prev, [pid]: stream };
              });
            }
          });
        }
      } catch (err) {
        console.warn(`[LiveKit] Failed to sync participants for callId=${callId}:`, err);
      } finally {
        if (syncParticipantsInFlightRef.current[callId] === syncTask) {
          delete syncParticipantsInFlightRef.current[callId];
        }
      }
    })();
    syncParticipantsInFlightRef.current[callId] = syncTask;
    return syncTask;
  };

  const joinLiveKitForCall = async (callObj: any, enableVideo: boolean): Promise<boolean> => {
    const callId = Number(callObj?.id || callObj?.Id || 0);
    if (!callId || callId <= 0) return false;
    if (endedCallIdsRef.current.has(callId) || otherDeviceHandledCallIdsRef.current.has(callId)) {
      logLK('info', 'Skipping LiveKit join for ended or other-device callId', { callId });
      return false;
    }

    if (!signalRConfirmedCallIdsRef.current.has(callId)) {
      console.log(`[LiveKit] Deferring Live API calls until SignalR confirms callId=${callId}`);
      awaitingLiveKitStartRef.current = { callId, enableVideo };
      return false;
    }

    if (
      liveKitRoomRef.current &&
      liveKitCallIdRef.current === callId &&
      liveKitRoomRef.current.state !== ConnectionState.Disconnected
    ) {
      return true;
    }
    if (liveKitConnectingRef.current && liveKitCallIdRef.current === callId) {
      const room = await liveKitConnectingRef.current;
      return Boolean(room);
    }

    // Set session lock synchronously BEFORE any await so concurrent callers cannot start duplicate connects
    const sessionId = ++liveKitSessionIdRef.current;
    liveKitCallIdRef.current = callId;
    const isSessionActive = () =>
      liveKitSessionIdRef.current === sessionId && liveKitCallIdRef.current === callId;

    setLiveKitConnectionState(ConnectionState.Connecting);

    const connectPromise = (async (): Promise<Room | null> => {
      try {
        // Wait for any in-flight teardown from a prior call before acquiring devices/sockets again
        if (lastDisconnectPromiseRef.current) {
          logLK('info', 'Awaiting previous LiveKit room teardown before joining new call', { callId });
          await lastDisconnectPromiseRef.current.catch(() => {});
        }

        const previousRoom = liveKitRoomRef.current;
        liveKitRoomRef.current = null;
        if (previousRoom) {
          await disconnectLiveKitRoom(previousRoom);
        }

        if (!isSessionActive() || endedCallIdsRef.current.has(callId)) {
          return null;
        }

        const result = await connectLiveKitCallRoom({
          callId,
          enableVideo,
          startMuted: isMutedRef.current,
          callbacks: {
            isCancelled: () => !isSessionActive(),
            resolvePersonId: resolveLiveKitPersonId,
            getDesiredMediaState: () => ({
              enableMic: !isMutedRef.current,
              enableVideo: isCameraEnabledRef.current,
            }),
            onConnectionStateChanged: (state) => {
              if (!isSessionActive()) return;
              setLiveKitConnectionState(state);
              if (state === ConnectionState.Connected || state === ConnectionState.Disconnected) {
                setLiveKitPoorConnection(false);
              }
            },
            onConnectionQualityChanged: (quality, isLocal) => {
              if (!isSessionActive() || !isLocal) return;
              const q = String(quality || '').toLowerCase();
              setLiveKitPoorConnection(q === 'poor' || q === 'lost');
            },
            onLocalStreamChanged: (stream, tracks) => {
              if (!isSessionActive()) return;
              localStreamRef.current = stream;
              setLocalStream(stream);
              setLocalVideoTrack(
                tracks?.videoTrack ??
                  (liveKitRoomRef.current
                    ? selectParticipantPrimaryTracks(liveKitRoomRef.current.localParticipant).videoTrack
                    : null)
              );
              if (localVideoRef.current && !tracks?.videoTrack) {
                localVideoRef.current.srcObject = stream;
                if (stream) {
                  localVideoRef.current.play().catch(() => {});
                }
              }
            },
            onRemoteParticipantUpdated: (mapped) => {
              if (!isSessionActive()) return;
              const pid = mapped.personId || resolveLiveKitPersonId(mapped.identity, mapped.name);
              setLiveKitRemoteMetaByPersonId((prev) => {
                const cur = prev[pid];
                if (cur && cur.identity === mapped.identity && cur.name === mapped.name) return prev;
                return { ...prev, [pid]: { identity: mapped.identity, name: mapped.name } };
              });
              setRemoteVideoTracks((prev) =>
                prev[pid] === mapped.videoTrack ? prev : { ...prev, [pid]: mapped.videoTrack }
              );
              setRemoteAudioTracks((prev) =>
                prev[pid] === mapped.audioTrack ? prev : { ...prev, [pid]: mapped.audioTrack }
              );
              if (mapped.stream) {
                setRemoteStreams((prev) => {
                  const existing = prev[pid];
                  const existingKey = existing
                    ? existing.getTracks().map((t) => t.id).sort().join(',')
                    : '';
                  const nextKey = mapped.stream!.getTracks().map((t) => t.id).sort().join(',');
                  if (existing && existingKey === nextKey) return prev;
                  return { ...prev, [pid]: mapped.stream! };
                });
              } else {
                delete remoteAudioStreamCacheRef.current[pid];
                if (remoteAudioRefs.current[pid]) {
                  try {
                    remoteAudioRefs.current[pid]!.pause();
                    remoteAudioRefs.current[pid]!.srcObject = null;
                  } catch {}
                }
                setRemoteStreams((prev) => {
                  if (!prev[pid]) return prev;
                  const copy = { ...prev };
                  delete copy[pid];
                  return copy;
                });
              }
              if (mapped.hasSubscribedAudio && liveKitRoomRef.current && !liveKitRoomRef.current.canPlaybackAudio) {
                setIsAudioPlaybackBlocked(true);
              }
              mergeLiveKitParticipantsIntoCall([], { ...mapped, personId: pid });
            },
            onRemoteParticipantRemoved: (personId) => {
              if (!isSessionActive()) return;
              delete remoteAudioStreamCacheRef.current[personId];
              setLiveKitRemoteMetaByPersonId((prev) => {
                if (!(personId in prev)) return prev;
                const copy = { ...prev };
                delete copy[personId];
                return copy;
              });
              if (remoteAudioRefs.current[personId]) {
                try {
                  remoteAudioRefs.current[personId]!.pause();
                  remoteAudioRefs.current[personId]!.srcObject = null;
                } catch {}
                delete remoteAudioRefs.current[personId];
              }
              if (remoteVideoRefs.current[personId]) {
                try {
                  remoteVideoRefs.current[personId]!.pause();
                  remoteVideoRefs.current[personId]!.srcObject = null;
                } catch {}
                delete remoteVideoRefs.current[personId];
              }
              setRemoteStreams((prev) => {
                if (!prev[personId]) return prev;
                const copy = { ...prev };
                delete copy[personId];
                return copy;
              });
              setRemoteVideoTracks((prev) => {
                if (!(personId in prev)) return prev;
                const copy = { ...prev };
                delete copy[personId];
                return copy;
              });
              setRemoteAudioTracks((prev) => {
                if (!(personId in prev)) return prev;
                const copy = { ...prev };
                delete copy[personId];
                return copy;
              });
              setActiveCall((prev: any) => {
                if (!prev) return prev;
                const nextList = (prev.participants || prev.Participants || []).map((p: any) => {
                  const pId = Number(p.personId || p.PersonId || p.id || p.Id);
                  if (pId === personId) {
                    return { ...p, status: 3, Status: 3 };
                  }
                  return p;
                });
                return { ...prev, participants: nextList, Participants: nextList };
              });
            },
            onSpeakersChanged: (levelsByPersonId) => {
              if (!isSessionActive()) return;
              setRemoteAudioLevels(levelsByPersonId);
            },
            onParticipantsSynced: (lkList) => {
              if (!isSessionActive()) return;
              mergeLiveKitParticipantsIntoCall(lkList);
            },
            onAudioPlaybackStatusChanged: (canPlayback) => {
              if (!isSessionActive()) return;
              setIsAudioPlaybackBlocked(!canPlayback);
            },
            onMediaDeviceError: (errorMessage) => {
              if (!isSessionActive()) return;
              triggerToast(`Media issue: ${errorMessage}`);
            },
            onDisconnected: (reason) => {
              if (isSessionActive()) {
                liveKitRoomRef.current = null;
                liveKitCallIdRef.current = null;
                setLiveKitConnectionState(ConnectionState.Disconnected);
                setIsAudioPlaybackBlocked(false);
                if (reason !== DisconnectReason.CLIENT_INITIATED && activeCallRef.current) {
                  triggerToast('Call connection lost. Please end and retry if audio stops.');
                }
              }
            },
          },
        });
        if (!isSessionActive()) {
          await disconnectLiveKitRoom(result.room);
          return null;
        }
        liveKitRoomRef.current = result.room;
        setLiveKitConnectionState(result.room.state);
        if (enableVideo && !result.mediaVerification.camPublished) {
          setIsCameraEnabled(false);
          if (result.mediaVerification.camError) {
            triggerToast('Camera unavailable. Continuing with audio only.');
          }
        }
        if (!isMutedRef.current && !result.mediaVerification.micPublished && result.mediaVerification.micError) {
          setIsMuted(true);
          triggerToast('Microphone unavailable. You can still listen to the call.');
        }
        return result.room;
      } catch (err) {
        logLK('error', `Could not connect callId=${callId}`, {
          error: (err as any)?.message || String(err),
        });
        if (isSessionActive()) {
          liveKitCallIdRef.current = null;
          setLiveKitConnectionState(ConnectionState.Disconnected);
          setIsAudioPlaybackBlocked(false);
          if (activeCallRef.current) {
            triggerToast('Could not connect call media. Please check your connection and try again.');
          }
        }
        return null;
      } finally {
        if (liveKitSessionIdRef.current === sessionId) {
          liveKitConnectingRef.current = null;
        }
      }
    })();

    liveKitConnectingRef.current = connectPromise;
    const connectedRoom = await connectPromise;
    return Boolean(connectedRoom);
  };

  const cleanupCallMediaResources = () => {
    logLK('info', 'Cleaning up LiveKit call media resources');

    // Invalidate any in-flight LiveKit join attempt and capture current room for ordered teardown
    liveKitSessionIdRef.current += 1;
    const roomToDisconnect = liveKitRoomRef.current;
    liveKitRoomRef.current = null;
    liveKitCallIdRef.current = null;
    liveKitConnectingRef.current = null;
    awaitingLiveKitStartRef.current = null;
    remoteAudioStreamCacheRef.current = {};

    if (roomToDisconnect) {
      const disconnectPromise = disconnectLiveKitRoom(roomToDisconnect).finally(() => {
        if (lastDisconnectPromiseRef.current === disconnectPromise) {
          lastDisconnectPromiseRef.current = null;
        }
      });
      lastDisconnectPromiseRef.current = disconnectPromise;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        try { track.stop(); } catch (e) {}
      });
      localStreamRef.current = null;
    }

    if (localVideoRef.current) {
      try {
        localVideoRef.current.pause();
        localVideoRef.current.srcObject = null;
      } catch (e) {}
    }

    Object.keys(remoteAudioRefs.current).forEach((key) => {
      const el = remoteAudioRefs.current[Number(key)];
      if (el) {
        try {
          el.pause();
          el.srcObject = null;
        } catch (e) {}
      }
    });
    remoteAudioRefs.current = {};

    Object.keys(remoteVideoRefs.current).forEach((key) => {
      const el = remoteVideoRefs.current[Number(key)];
      if (el) {
        try {
          el.pause();
          el.srcObject = null;
        } catch (e) {}
      }
    });
    remoteVideoRefs.current = {};
  };

  const cleanupActiveCall = () => {
    stopRinging();
    playCallDisconnectSound();

    const endedCallId = Number(
      activeCallRef.current?.id || activeCallRef.current?.Id || liveKitCallIdRef.current || 0
    );
    if (endedCallId > 0) {
      endedCallIdsRef.current.add(endedCallId);
      signalRConfirmedCallIdsRef.current.delete(endedCallId);
    }
    acceptInProgressCallIdRef.current = null;

    setLocalStream(prev => {
      if (prev) {
        prev.getTracks().forEach(track => {
          try { track.stop(); } catch (e) {}
        });
      }
      return null;
    });

    cleanupCallMediaResources();

    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    if (analyserIntervalRef.current) {
      clearInterval(analyserIntervalRef.current);
      analyserIntervalRef.current = null;
    }
    if (idleResetTimerRef.current) {
      clearTimeout(idleResetTimerRef.current);
      idleResetTimerRef.current = null;
    }

    setActiveCall(null);
    setIncomingCall(null);
    setCallDuration(0);
    setLocalVideoTrack(null);
    setRemoteStreams({});
    setRemoteVideoTracks({});
    setRemoteAudioTracks({});
    syncParticipantsInFlightRef.current = {};
    setRemoteAudioLevels({});
    setLiveKitConnectionState(ConnectionState.Disconnected);
    setLiveKitPoorConnection(false);
    setLiveKitRemoteMetaByPersonId({});
    setCameraFacingMode('user');
    cameraFacingModeRef.current = 'user';
    setIsHoldingCameraBtn(false);
    if (cameraLongPressTimerRef.current) {
      clearTimeout(cameraLongPressTimerRef.current);
      cameraLongPressTimerRef.current = null;
    }
    setIsAudioPlaybackBlocked(false);
    setIsMuted(false);
    setIsSpeakerMuted(false);
    setIsCameraEnabled(true);
    setIsScreenSharing(false);
    setIsCallMinimized(false);
    setCallState('disconnected');
    idleResetTimerRef.current = setTimeout(() => {
      idleResetTimerRef.current = null;
      setCallState(prev => prev === 'disconnected' ? 'idle' : prev);
    }, 1500);
  };

  const dismissCallHandledByOtherDevice = (callId: number, chatId?: number) => {
    if (callId > 0) {
      otherDeviceHandledCallIdsRef.current.add(callId);
      signalRConfirmedCallIdsRef.current.delete(callId);
      if (awaitingLiveKitStartRef.current?.callId === callId) {
        awaitingLiveKitStartRef.current = null;
      }
      if (acceptInProgressCallIdRef.current === callId) {
        acceptInProgressCallIdRef.current = null;
      }
    }

    const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
    const activeChatId = Number(activeCallRef.current?.chatId || activeCallRef.current?.ChatId || 0);
    const isMatchingActive =
      (callId > 0 && (activeId === callId || liveKitCallIdRef.current === callId)) ||
      (callId <= 0 && Boolean(chatId) && activeChatId === Number(chatId));

    if (!isMatchingActive) {
      return;
    }

    stopRinging();

    setLocalStream(prev => {
      if (prev) {
        prev.getTracks().forEach(track => {
          try { track.stop(); } catch (e) {}
        });
      }
      return null;
    });

    cleanupCallMediaResources();

    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    if (analyserIntervalRef.current) {
      clearInterval(analyserIntervalRef.current);
      analyserIntervalRef.current = null;
    }
    if (idleResetTimerRef.current) {
      clearTimeout(idleResetTimerRef.current);
      idleResetTimerRef.current = null;
    }

    setActiveCall(null);
    setIncomingCall(null);
    setCallDuration(0);
    setLocalVideoTrack(null);
    setRemoteStreams({});
    setRemoteVideoTracks({});
    setRemoteAudioTracks({});
    syncParticipantsInFlightRef.current = {};
    setRemoteAudioLevels({});
    setLiveKitConnectionState(ConnectionState.Disconnected);
    setLiveKitPoorConnection(false);
    setLiveKitRemoteMetaByPersonId({});
    setCameraFacingMode('user');
    cameraFacingModeRef.current = 'user';
    setIsHoldingCameraBtn(false);
    if (cameraLongPressTimerRef.current) {
      clearTimeout(cameraLongPressTimerRef.current);
      cameraLongPressTimerRef.current = null;
    }
    setIsAudioPlaybackBlocked(false);
    setIsMuted(false);
    setIsSpeakerMuted(false);
    setIsCameraEnabled(true);
    setIsScreenSharing(false);
    setIsCallMinimized(false);
    setCallState('idle');
  };

  useEffect(() => {
    const handleBrowserUnload = () => {
      if (activeCallRef.current || liveKitRoomRef.current || localStreamRef.current) {
        cleanupCallMediaResources();
      }
    };
    window.addEventListener('beforeunload', handleBrowserUnload);
    window.addEventListener('pagehide', handleBrowserUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBrowserUnload);
      window.removeEventListener('pagehide', handleBrowserUnload);
    };
  }, []);

  const proceedWithStartCall = async (type: number, overrideChat?: ChatRoom | null) => {
    const targetChat = overrideChat || activeChat;
    if (!targetChat) return;
    try {
      triggerHaptic('call');
      if (idleResetTimerRef.current) {
        clearTimeout(idleResetTimerRef.current);
        idleResetTimerRef.current = null;
      }
      const isVideoCall = Number(type) === 2;
      setIsMuted(false);
      setIsScreenSharing(false);
      setIsCameraEnabled(isVideoCall);

      await requestCallMediaPermissions(isVideoCall);
      await ensureChatGroupJoined(targetChat.id);
      const response = await startCall(parseInt(targetChat.id), type);
      const callData = response?.data ?? response?.Data ?? response;
      if (callData) {
        const callId = Number(callData.id || callData.Id || 0);
        endedCallIdsRef.current.delete(callId);
        otherDeviceHandledCallIdsRef.current.delete(callId);
        setActiveCall(callData);
        setCallState('ringing_outgoing');
        if (callId > 0) {
          void invokeCallDeviceHandler(callData.chatId || callData.ChatId || targetChat.id, callId);
        }
        if (callId > 0 && signalRConfirmedCallIdsRef.current.has(callId)) {
          void joinLiveKitForCall(callData, isVideoCall);
        } else if (callId > 0) {
          logLK('info', 'Waiting for SignalR response before joining LiveKit room', { callId, source: 'proceedWithStartCall' });
          awaitingLiveKitStartRef.current = { callId, enableVideo: isVideoCall };
        }
      }
    } catch (err) {
      console.error("Failed to start call", err);
      triggerToast("Could not start call. Please try again.");
    }
  };

  const handleTriggerStartCall = async (type: number, overrideChat?: ChatRoom | null) => {
    const targetChat = overrideChat || activeChat;
    if (!targetChat) return;
    if (liveKitRoomRef.current) {
      void tryStartRoomAudio(liveKitRoomRef.current);
    }
    proceedWithStartCall(type, targetChat);
  };

  const proceedWithAcceptCall = async () => {
    if (!activeCall) return;
    stopIncomingVideoPreview();
    const callId = activeCall.id || activeCall.Id;
    const numericCallId = Number(callId);
    if (numericCallId > 0 && otherDeviceHandledCallIdsRef.current.has(numericCallId)) return;
    if (acceptInProgressCallIdRef.current === numericCallId) return;
    acceptInProgressCallIdRef.current = numericCallId;
    try {
      triggerHaptic('medium');
      if (idleResetTimerRef.current) {
        clearTimeout(idleResetTimerRef.current);
        idleResetTimerRef.current = null;
      }
      endedCallIdsRef.current.delete(numericCallId);
      const callChatId = activeCall.chatId || activeCall.ChatId;
      const isVideoCall = isVideoCallFlag(activeCall);
      const currentUid = getCurrentPersonId();

      await ensureChatGroupJoined(callChatId);
      
      await acceptCall(numericCallId)
        .catch((err) => console.warn("HTTP AcceptCall failed, proceeding locally:", err));

      void invokeCallDeviceHandler(callChatId, numericCallId);

      // Automatically transition to chats view on call acceptance
      if (onNavigateToChats) {
        onNavigateToChats();
      }

      // Automatically open the matching chat room on call acceptance
      if (callChatId) {
        const matchingChat = localChatListRef.current.find(c => Number(c.id) === Number(callChatId));
        if (matchingChat) {
          setActiveChat(matchingChat);
        }
      }

      setIsMuted(false);
      setIsScreenSharing(false);
      setIsCameraEnabled(isVideoCall);
      setIncomingCall(null);

      const connectedCall = {
        ...activeCall,
        status: 2,
        Status: 2,
        answeredAt: activeCall.answeredAt || new Date().toISOString()
      };
      setActiveCall(connectedCall);
      setCallState('connected');
      stopRinging();
      playCallConnectSound();
      
      setCallDuration(0);
      if (callTimerRef.current) clearInterval(callTimerRef.current);
      callTimerRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);

      await requestCallMediaPermissions(isVideoCall);

      updateCallInLogs(connectedCall);

      const toggleDto = {
        callId: numericCallId,
        CallId: numericCallId,
        chatId: parseInt(callChatId),
        ChatId: parseInt(callChatId),
        personId: currentUid,
        PersonId: currentUid,
        isMuted: isMutedRef.current,
        IsMuted: isMutedRef.current,
        isCameraEnabled: isCameraEnabledRef.current,
        IsCameraEnabled: isCameraEnabledRef.current,
        isSharing: isScreenSharingRef.current,
        IsSharing: isScreenSharingRef.current
      };
      await invokeCallHub("ToggleCallItems", toggleDto);

      if (numericCallId > 0 && signalRConfirmedCallIdsRef.current.has(numericCallId)) {
        const joinedLk = await joinLiveKitForCall(connectedCall, isVideoCall);
        if (joinedLk) {
          await syncLiveKitParticipants(numericCallId);
        }
      } else if (numericCallId > 0) {
        logLK('info', 'Waiting for SignalR confirmation before joining LiveKit room', { callId: numericCallId, source: 'proceedWithAcceptCall' });
        awaitingLiveKitStartRef.current = { callId: numericCallId, enableVideo: isVideoCall };
      }
    } catch (err) {
      console.error("Failed to accept call", err);
    } finally {
      if (acceptInProgressCallIdRef.current === numericCallId) {
        acceptInProgressCallIdRef.current = null;
      }
    }
  };

  const handleAcceptCall = async () => {
    if (!activeCall) return;
    if (liveKitRoomRef.current) {
      void tryStartRoomAudio(liveKitRoomRef.current);
    }
    proceedWithAcceptCall();
  };

  const handleRejectCall = async () => {
    if (!activeCall) return;
    stopIncomingVideoPreview();
    const savedCall = activeCall;
    try {
      triggerHaptic('heavy');
      const callId = activeCall.id || activeCall.Id;
      const currentStatus = activeCall.status !== undefined ? activeCall.status : activeCall.Status;
      const isConnected = callState === 'connected' || Number(currentStatus) === 2 || currentStatus === 'Connected';
      
      if (!isConnected) {
        await rejectCall(Number(callId))
          .catch(() => console.warn("HTTP RejectCall failed"));
      } else {
        console.warn("Attempted to call RejectCall on a connected call. Calling EndCall instead.");
        await endCall(Number(callId))
          .catch(() => console.warn("HTTP EndCall failed"));
      }
    } catch (err) {
      console.warn("Error rejecting call", err);
    } finally {
      cleanupActiveCall();
      updateCallInLogs({ ...savedCall, status: 5, isMissed: true }, savedCall);
    }
  };

  const handleEndCall = async () => {
    if (!activeCall) return;
    const savedCall = activeCall;
    try {
      triggerHaptic('heavy');
      const callId = activeCall.id || activeCall.Id;
      const currentStatus = activeCall.status !== undefined ? activeCall.status : activeCall.Status;
      const isConnected = callState === 'connected' || Number(currentStatus) === 2 || currentStatus === 'Connected';
      
      if (isConnected) {
        await endCall(Number(callId))
          .catch(() => console.warn("Backend EndCall failed, doing local cleanup"));
      } else {
        await rejectCall(Number(callId))
          .catch(() => console.warn("HTTP RejectCall failed"));
      }
    } catch (err) {
      console.error("Failed to end call", err);
    } finally {
      cleanupActiveCall();
      updateCallInLogs({ ...savedCall, status: 3 }, savedCall);
    }
  };

  const handleToggleMic = async () => {
    if (!activeCall) return;
    try {
      const nextMuted = !isMutedRef.current;
      setIsMuted(nextMuted);

      if (liveKitRoomRef.current && liveKitRoomRef.current.state === ConnectionState.Connected) {
        const room = liveKitRoomRef.current;
        if (isAudioPlaybackBlocked || !room.canPlaybackAudio) {
          void tryStartRoomAudio(room).then((allowed) => setIsAudioPlaybackBlocked(!allowed));
        }
        const verification = await ensureLiveKitLocalTracks(
          room,
          {
            enableMic: !nextMuted,
            enableVideo: isCameraEnabledRef.current,
          },
          'toggle-mic'
        );
        if (!nextMuted && !verification.micPublished && verification.micError) {
          setIsMuted(true);
          triggerToast(`Microphone unavailable: ${verification.micError}`);
          return;
        }
      } else {
        logLK('warn', 'Mic toggle queued while LiveKit room is not yet connected', { nextMuted });
      }
      
      const currentUid = getCurrentPersonId();
      await invokeCallHub("ToggleCallItems", { 
        callId: Number(activeCall.id || activeCall.Id), 
        chatId: parseInt(activeCall.chatId || activeCall.ChatId),
        personId: currentUid,
        isMuted: nextMuted,
        isCameraEnabled: isCameraEnabledRef.current,
        isSharing: isScreenSharingRef.current,
        CallId: Number(activeCall.id || activeCall.Id), 
        ChatId: parseInt(activeCall.chatId || activeCall.ChatId),
        PersonId: currentUid,
        IsMuted: nextMuted,
        IsCameraEnabled: isCameraEnabledRef.current,
        IsSharing: isScreenSharingRef.current
      });
    } catch (err) {
      logLK('warn', 'Failed to toggle microphone', { error: (err as any)?.message || String(err) });
    }
  };

  const handleToggleCamera = async () => {
    if (!activeCall) return;
    try {
      const nextCam = !isCameraEnabledRef.current;
      let effectiveCam = nextCam;
      setIsCameraEnabled(nextCam);

      if (liveKitRoomRef.current && liveKitRoomRef.current.state === ConnectionState.Connected) {
        const room = liveKitRoomRef.current;
        const verification = await ensureLiveKitLocalTracks(
          room,
          {
            enableMic: !isMutedRef.current,
            enableVideo: nextCam,
          },
          'toggle-camera'
        );
        if (nextCam && !verification.camPublished) {
          effectiveCam = false;
          setIsCameraEnabled(false);
          if (verification.camError) {
            triggerToast(`Camera unavailable: ${verification.camError}`);
          }
        }
        const lkStream = buildStreamFromParticipant(room.localParticipant);
        const primaryLocal = selectParticipantPrimaryTracks(room.localParticipant);
        localStreamRef.current = lkStream;
        setLocalStream(lkStream);
        setLocalVideoTrack(primaryLocal.videoTrack);
        if (localVideoRef.current && !primaryLocal.videoTrack) {
          localVideoRef.current.srcObject = lkStream;
          if (lkStream) localVideoRef.current.play().catch(() => {});
        }
      } else {
        logLK('warn', 'Camera toggle queued while LiveKit room is not yet connected', { nextCam });
      }
      
      const currentUid = getCurrentPersonId();
      await invokeCallHub("ToggleCallItems", { 
        callId: Number(activeCall.id || activeCall.Id), 
        chatId: parseInt(activeCall.chatId || activeCall.ChatId),
        personId: currentUid,
        isMuted: isMutedRef.current,
        isCameraEnabled: effectiveCam,
        isSharing: isScreenSharingRef.current,
        CallId: Number(activeCall.id || activeCall.Id), 
        ChatId: parseInt(activeCall.chatId || activeCall.ChatId),
        PersonId: currentUid,
        IsMuted: isMutedRef.current,
        IsCameraEnabled: effectiveCam,
        IsSharing: isScreenSharingRef.current
      });
    } catch (err) {
      logLK('warn', 'Failed to toggle camera', { error: (err as any)?.message || String(err) });
    }
  };

  const handleSwitchCamera = async () => {
    if (!activeCall) return;
    const nextFacing: 'user' | 'environment' =
      cameraFacingModeRef.current === 'user' ? 'environment' : 'user';
    try {
      const room = liveKitRoomRef.current;
      if (!room || room.state !== ConnectionState.Connected) {
        setCameraFacingMode(nextFacing);
        cameraFacingModeRef.current = nextFacing;
        triggerToast(nextFacing === 'environment' ? 'Switched to rear camera' : 'Switched to front camera');
        return;
      }

      const result = await switchLiveKitCamera(room, nextFacing);
      if (result.success) {
        setCameraFacingMode(nextFacing);
        cameraFacingModeRef.current = nextFacing;
        setIsCameraEnabled(true);
        const lkStream = buildStreamFromParticipant(room.localParticipant);
        const primaryLocal = selectParticipantPrimaryTracks(room.localParticipant);
        localStreamRef.current = lkStream;
        setLocalStream(lkStream);
        setLocalVideoTrack(primaryLocal.videoTrack);
        if (localVideoRef.current && !primaryLocal.videoTrack) {
          localVideoRef.current.srcObject = lkStream;
          if (lkStream) localVideoRef.current.play().catch(() => {});
        }
        triggerToast(nextFacing === 'environment' ? 'Switched to rear camera' : 'Switched to front camera');

        const currentUid = getCurrentPersonId();
        await invokeCallHub("ToggleCallItems", {
          callId: Number(activeCall.id || activeCall.Id),
          chatId: parseInt(activeCall.chatId || activeCall.ChatId),
          personId: currentUid,
          isMuted: isMutedRef.current,
          isCameraEnabled: true,
          isSharing: isScreenSharingRef.current,
          CallId: Number(activeCall.id || activeCall.Id),
          ChatId: parseInt(activeCall.chatId || activeCall.ChatId),
          PersonId: currentUid,
          IsMuted: isMutedRef.current,
          IsCameraEnabled: true,
          IsSharing: isScreenSharingRef.current,
        }).catch(() => {});
      } else if (result.error) {
        triggerToast(`Could not switch camera: ${result.error}`);
      }
    } catch (err) {
      logLK('warn', 'Failed to switch camera', { error: (err as any)?.message || String(err) });
    }
  };

  const handleCameraBtnPointerDown = () => {
    cameraLongPressTriggeredRef.current = false;
    setIsHoldingCameraBtn(true);
    if (cameraLongPressTimerRef.current) {
      clearTimeout(cameraLongPressTimerRef.current);
    }
    cameraLongPressTimerRef.current = setTimeout(() => {
      cameraLongPressTimerRef.current = null;
      cameraLongPressTriggeredRef.current = true;
      setIsHoldingCameraBtn(false);
      triggerHaptic('medium');
      void handleSwitchCamera();
    }, 1000);
  };

  const cancelCameraBtnLongPress = () => {
    setIsHoldingCameraBtn(false);
    if (cameraLongPressTimerRef.current) {
      clearTimeout(cameraLongPressTimerRef.current);
      cameraLongPressTimerRef.current = null;
    }
  };

  const stopScreenShareAndRestore = async () => {
    if (liveKitRoomRef.current && liveKitRoomRef.current.state === ConnectionState.Connected) {
      logLK('info', 'Unpublishing LiveKit screen share track');
      await liveKitRoomRef.current.localParticipant.setScreenShareEnabled(false).catch((e) => {
        logLK('warn', 'Failed to stop LiveKit screen share', { error: (e as any)?.message || String(e) });
      });
      const lkStream = buildStreamFromParticipant(liveKitRoomRef.current.localParticipant);
      const primaryLocal = selectParticipantPrimaryTracks(liveKitRoomRef.current.localParticipant);
      localStreamRef.current = lkStream;
      setLocalStream(lkStream);
      setLocalVideoTrack(primaryLocal.videoTrack);
      if (localVideoRef.current && !primaryLocal.videoTrack) {
        localVideoRef.current.srcObject = lkStream;
      }
    }

    setIsScreenSharing(false);
    triggerToast("Screen Sharing Stopped");

    if (activeCallRef.current) {
      const currentUid = getCurrentPersonId();
      await invokeCallHub("ToggleCallItems", {
        callId: Number(activeCallRef.current.id || activeCallRef.current.Id),
        chatId: parseInt(activeCallRef.current.chatId || activeCallRef.current.ChatId),
        personId: currentUid,
        isMuted: isMutedRef.current,
        isCameraEnabled: isCameraEnabledRef.current,
        isSharing: false,
        CallId: Number(activeCallRef.current.id || activeCallRef.current.Id),
        ChatId: parseInt(activeCallRef.current.chatId || activeCallRef.current.ChatId),
        PersonId: currentUid,
        IsMuted: isMutedRef.current,
        IsCameraEnabled: isCameraEnabledRef.current,
        IsSharing: false
      });
    }
  };

  const handleToggleScreenShare = async () => {
    if (!activeCall) return;
    try {
      if (isScreenSharingRef.current) {
        await stopScreenShareAndRestore();
        return;
      }

      if (!liveKitRoomRef.current || liveKitRoomRef.current.state !== ConnectionState.Connected) {
        logLK('warn', 'Cannot start screen share: LiveKit room is not connected');
        triggerToast("Connecting to call room… please try again.");
        return;
      }

      try {
        logLK('info', 'Publishing LiveKit screen share track');
        await liveKitRoomRef.current.localParticipant.setScreenShareEnabled(true);
        setIsScreenSharing(true);
        const lkStream = buildStreamFromParticipant(liveKitRoomRef.current.localParticipant);
        const primaryLocal = selectParticipantPrimaryTracks(liveKitRoomRef.current.localParticipant);
        localStreamRef.current = lkStream;
        setLocalStream(lkStream);
        setLocalVideoTrack(primaryLocal.videoTrack);
        triggerToast("Screen Sharing Active");
        const currentUid = getCurrentPersonId();
        await invokeCallHub("ToggleCallItems", {
          callId: Number(activeCall.id || activeCall.Id),
          chatId: parseInt(activeCall.chatId || activeCall.ChatId),
          personId: currentUid,
          isMuted: isMutedRef.current,
          isCameraEnabled: isCameraEnabledRef.current,
          isSharing: true,
          CallId: Number(activeCall.id || activeCall.Id),
          ChatId: parseInt(activeCall.chatId || activeCall.ChatId),
          PersonId: currentUid,
          IsMuted: isMutedRef.current,
          IsCameraEnabled: isCameraEnabledRef.current,
          IsSharing: true
        });
      } catch (err) {
        logLK('warn', 'LiveKit screen share denied or failed', { error: (err as any)?.message || String(err) });
        setIsScreenSharing(false);
      }
    } catch (err) {
      logLK('warn', 'Failed to toggle screen sharing', { error: (err as any)?.message || String(err) });
    }
  };

  // Chat Bubble Theme, Wallpapers, Pinning, and Menus
  const [chatThemeColor, setChatThemeColor] = useState(() => {
    return getGlobalChatTheme().sentBubbleColor || '#00A884';
  });
  const [chatThemeRevision, setChatThemeRevision] = useState(0);
  const [activeWallpaperUrl, setActiveWallpaperUrl] = useState<string | null>(null);
  const [pinnedChatIds, setPinnedChatIds] = useState<string[]>(() => getPinnedChatIds());
  const [showChatHeaderMenu, setShowChatHeaderMenu] = useState(false);
  const chatHeaderMenuRef = useRef<HTMLDivElement | null>(null);
  const [themeEditorTarget, setThemeEditorTarget] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (!showChatHeaderMenu) return;

    const handleOutsidePointer = (e: PointerEvent | MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (chatHeaderMenuRef.current && target && chatHeaderMenuRef.current.contains(target)) {
        return;
      }
      setShowChatHeaderMenu(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowChatHeaderMenu(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointer, true);
    document.addEventListener('mousedown', handleOutsidePointer, true);
    document.addEventListener('touchstart', handleOutsidePointer, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer, true);
      document.removeEventListener('mousedown', handleOutsidePointer, true);
      document.removeEventListener('touchstart', handleOutsidePointer, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [showChatHeaderMenu]);
  const [chatActionSheetChat, setChatActionSheetChat] = useState<ChatRoom | null>(null);
  const [profilePreviewChat, setProfilePreviewChat] = useState<ChatRoom | null>(null);
  const chatLongPressTimerRef = useRef<number | null>(null);
  const chatLongPressTriggeredRef = useRef<boolean>(false);

  const [recordingState, setRecordingState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [recordedBlobs, setRecordedBlobs] = useState<Blob[]>([]);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewCurrentTime, setPreviewCurrentTime] = useState(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    const handleStorageChange = () => {
      const globalTheme = getGlobalChatTheme();
      setChatThemeColor(globalTheme.sentBubbleColor || '#00A884');
      setChatThemeRevision((r) => r + 1);
    };
    const handlePinsChange = () => {
      setPinnedChatIds(getPinnedChatIds());
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('chat_theme_updated', handleStorageChange);
    window.addEventListener('chat_pins_updated', handlePinsChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('chat_theme_updated', handleStorageChange);
      window.removeEventListener('chat_pins_updated', handlePinsChange);
    };
  }, []);

  // API Loading states
  const [isChatsLoading, setIsChatsLoading] = useState(false);
  const [isMessagesLoading, setIsMessagesLoading] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [chatGroupError, setChatGroupError] = useState('');
  const [isCreatingDirect, setIsCreatingDirect] = useState(false);
  const [chatDirectError, setChatDirectError] = useState('');

  // Audio / Recording states
  const [isRecording, setIsRecording] = useState(false);
  const [isRecordingLocked, setIsRecordingLocked] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [recordingStream, setRecordingStream] = useState<MediaStream | null>(null);
  const [micDragOffsetX, setMicDragOffsetX] = useState(0);
  const [micDragOffsetY, setMicDragOffsetY] = useState(0);
  const recordingIntervalRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const micHoldStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const micLockedDuringDragRef = useRef(false);
  const micCancelledDuringDragRef = useRef(false);

  // File Inputs & Attachments
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [showAttachmentSheet, setShowAttachmentSheet] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const shouldSnapToBottomRef = useRef<boolean>(false);
  const lastOpenedChatIdRef = useRef<string | null>(null);
  
  // Modals / Overlays
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showDirectMessage, setShowDirectMessage] = useState(false);
  const [isSearchingContacts, setIsSearchingContacts] = useState(false);
  const [contactSearchQuery, setContactSearchQuery] = useState('');
  const [showChatInfo, setShowChatInfo] = useState(false);

  // Group creation inputs
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDescription, setNewGroupDescription] = useState('');
  const [newGroupParticipants, setNewGroupParticipants] = useState<number[]>([]);
  const [newGroupImage, setNewGroupImage] = useState<File | null>(null);
  const [newGroupStep, setNewGroupStep] = useState<'members' | 'details'>('members');
  const [isSearchingGroupMembers, setIsSearchingGroupMembers] = useState(false);
  const [groupMemberSearchQuery, setGroupMemberSearchQuery] = useState('');
  const [newDirectUserId, setNewDirectUserId] = useState<number | null>(null);
  const [chatFilter, setChatFilter] = useState<'all' | 'unread' | 'groups'>('all');
  const [isSearchChatsOpen, setIsSearchChatsOpen] = useState(false);
  const { isOpen: isGboardOpen } = useKeyboard();

  // App names list for selection
  const [availablePersons, setAvailablePersons] = useState<any[]>([]);

  // Cropping States
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
  const [showCropper, setShowCropper] = useState(false);
  const [groupImagePreview, setGroupImagePreview] = useState<string | null>(null);
  const [cropperTarget, setCropperTarget] = useState<'create' | 'edit' | null>(null);

  // Group Editing & Deletion States
  const [isEditingGroupChat, setIsEditingGroupChat] = useState(false);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupDescription, setEditGroupDescription] = useState('');
  const [editGroupImage, setEditGroupImage] = useState<File | null>(null);
  const [editGroupImagePreview, setEditGroupImagePreview] = useState<string | null>(null);
  const [isUpdatingGroup, setIsUpdatingGroup] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingChat, setIsDeletingChat] = useState(false);
  const [selectedToAdd, setSelectedToAdd] = useState<number[]>([]);
  const [pressedMessageRect, setPressedMessageRect] = useState<DOMRect | null>(null);

  // Inline Message Action states
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  // Long-press Selection & Forwarding States
  const [overlayMessageId, setOverlayMessageId] = useState<string | null>(null);
  const [showForwardDialog, setShowForwardDialog] = useState(false);
  const [messageToForward, setMessageToForward] = useState<any>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const touchStartPosRef = useRef<{ clientX: number, clientY: number } | null>(null);

  // Auto-filled Attachment field states (MessageAttachmentDto)
  const [showAttachmentModal, setShowAttachmentModal] = useState(false);
  const [attachmentFileName, setAttachmentFileName] = useState('');
  const [attachmentContentType, setAttachmentContentType] = useState('');
  const [attachmentFileSize, setAttachmentFileSize] = useState(0);
  const [attachmentPathBase64, setAttachmentPathBase64] = useState('');
  const [attachmentThumbnailPath, setAttachmentThumbnailPath] = useState('');
  const [attachmentType, setAttachmentType] = useState<MessageType>(MessageType.File);
  const [attachmentCaption, setAttachmentCaption] = useState('');

  type MediaPreviewItem = {
    fileName: string;
    contentType: string;
    fileSize: number;
    pathBase64: string;
    type: MessageType;
  };
  const [mediaPreviews, setMediaPreviews] = useState<MediaPreviewItem[]>([]);
  const [mediaActiveIndex, setMediaActiveIndex] = useState(0);
  const [isPreparingAttachments, setIsPreparingAttachments] = useState(false);
  const [isSendingAttachment, setIsSendingAttachment] = useState(false);
  const activeFileReadersRef = useRef<FileReader[]>([]);
  const attachmentAbortRef = useRef<AbortController | null>(null);
  const pendingAttachmentTempIdsRef = useRef<Set<string>>(new Set());
  const sendingAttachmentLockRef = useRef(false);
  const attachmentOpIdRef = useRef(0);

  // Participant Management input
  const [recipientIdToAdd, setRecipientIdToAdd] = useState('');
  const [isManagingParticipants, setIsManagingParticipants] = useState(false);

  // Messages log list
  const [messages, setMessages] = useState<any[]>([]);

  // Fetch Current User Details to determine isMe
  useEffect(() => {
    const syncCurrentUserAndPersons = () => {
      try {
        const user = getUserDetails();
        if (user) {
          const resolvedId = Number(user.personId || user.PersonId || user.id || user.Id || 0);
          if (resolvedId > 0) {
            setCurrentUserId(resolvedId);
          }
        }
        const appNames = getStoredAppNamesList();
        if (appNames) {
          const possibleArrays = [
            appNames,
            appNames.personIdNames,
            appNames.PersonIdNames,
            appNames.personNamesId,
            appNames.PersonNamesId,
            appNames.result?.personIdNames,
            appNames.result?.PersonIdNames,
            appNames.result?.personNamesId,
            appNames.result?.PersonNamesId,
            appNames.Result?.personIdNames,
            appNames.Result?.PersonIdNames,
            appNames.Result?.personNamesId,
            appNames.Result?.PersonNamesId,
            appNames.data?.personIdNames,
            appNames.data?.PersonIdNames,
            appNames.data?.personNamesId,
            appNames.data?.PersonNamesId,
            appNames.Data?.personIdNames,
            appNames.Data?.PersonIdNames,
            appNames.Data?.personNamesId,
            appNames.Data?.PersonNamesId,
          ];
          const foundArray = possibleArrays.find(arr => Array.isArray(arr));
          if (foundArray) {
            setAvailablePersons(foundArray);
          }
        }
      } catch (err) {
        console.warn("Could not retrieve current user details", err);
      }
    };
    syncCurrentUserAndPersons();
    window.addEventListener('storage', syncCurrentUserAndPersons);
    window.addEventListener('app_names_updated', syncCurrentUserAndPersons);
    return () => {
      window.removeEventListener('storage', syncCurrentUserAndPersons);
      window.removeEventListener('app_names_updated', syncCurrentUserAndPersons);
    };
  }, []);

  // Send active chat room joining update only if this chat has not already been joined since login
  useEffect(() => {
    if (activeChat && activeChat.id) {
      const numericId = parseInt(activeChat.id);
      if (!isNaN(numericId) && shouldCallJoinChatRest(numericId)) {
        joinChatRoom(numericId).catch(err => {
          unmarkJoinChatRest(numericId);
          console.warn("Join Chat API returned error:", err.message);
        });
      }

      if (!isNaN(numericId) && !hasJoinedSignalRChat(numericId)) {
        void joinSignalRChatOnce(numericId);
      }
    }
  }, [activeChat?.id]);

  // Keep references to active States for Event Listeners
  const activeChatRef = useRef<ChatRoom | null>(null);
  const isViewActiveRef = useRef<boolean>(isViewActive);
  useEffect(() => {
    isViewActiveRef.current = isViewActive;
  }, [isViewActive]);

  useEffect(() => {
    (window as any).__activeChatId = activeChat?.id || null;
    activeChatRef.current = activeChat;
    setIsSearchingMessages(false);
    setMessageSearchQuery('');
    setShowChatHeaderMenu(false);
  }, [activeChat]);

  const currentUserIdRef = useRef<number>(0);
  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  const markChatRead = (chatId: string | number | null | undefined) => {
    if (!chatId) return;
    const chatIdStr = String(chatId);
    const nowIso = new Date().toISOString();
    setChatLastRead(chatIdStr, nowIso);
    const currentUid = Number(currentUserIdRef.current);

    setLocalChatList((prev) =>
      prev.map((c) => {
        if (String(c.id) !== chatIdStr) return c;
        const updatedParticipants = (c.participants || []).map((p: any) => {
          const pIdNum = Number(p.personId || p.PersonId || p.id || p.Id || 0);
          if (currentUid && pIdNum === currentUid) {
            return { ...p, lastReadAt: nowIso, LastReadAt: nowIso };
          }
          return p;
        });
        const updated = { ...c, unread: 0, participants: updatedParticipants };
        saveData(STORES.CHATS, updated).catch(() => {});
        return updated;
      })
    );

    setActiveChat((prev) => {
      if (!prev || String(prev.id) !== chatIdStr) return prev;
      const updatedParticipants = (prev.participants || []).map((p: any) => {
        const pIdNum = Number(p.personId || p.PersonId || p.id || p.Id || 0);
        if (currentUid && pIdNum === currentUid) {
          return { ...p, lastReadAt: nowIso, LastReadAt: nowIso };
        }
        return p;
      });
      return { ...prev, unread: 0, participants: updatedParticipants };
    });

    api.get(`/Message/MarkAsRead?chatId=${encodeURIComponent(chatIdStr)}`).catch(() => {});
  };

  const resolvedActiveTheme = useMemo(() => {
    return resolveChatTheme(activeChat?.id);
  }, [activeChat?.id, chatThemeRevision]);

  useEffect(() => {
    let alive = true;
    if (
      resolvedActiveTheme.wallpaperType === 'image' &&
      resolvedActiveTheme.wallpaperImageId &&
      !resolvedActiveTheme.wallpaperImageId.startsWith('preset_wp_')
    ) {
      getWallpaperImage(resolvedActiveTheme.wallpaperImageId).then((url) => {
        if (alive) setActiveWallpaperUrl(url);
      });
    } else {
      setActiveWallpaperUrl(null);
    }
    return () => {
      alive = false;
    };
  }, [resolvedActiveTheme.wallpaperType, resolvedActiveTheme.wallpaperImageId]);

  const [isAppDark, setIsAppDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const syncAppDark = () => {
      setIsAppDark(document.documentElement.classList.contains('dark'));
    };
    const obs = new MutationObserver(syncAppDark);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const sentBubbleBg = resolvedActiveTheme.sentBubbleColor || chatThemeColor || '#00A884';
  const sentBubbleIsLight = isColorLight(sentBubbleBg);
  const sentBubbleText = getContrastTextColor(sentBubbleBg);
  const hasCustomReceivedBg = !!resolvedActiveTheme.receivedBubbleColor;
  const receivedBubbleBg = resolvedActiveTheme.receivedBubbleColor || undefined;
  const receivedBubbleIsLight = hasCustomReceivedBg ? isColorLight(receivedBubbleBg) : !isAppDark;
  const receivedBubbleText = hasCustomReceivedBg
    ? getContrastTextColor(receivedBubbleBg)
    : isAppDark
    ? '#E9EDEF'
    : '#111B21';
  const msgFontSize = resolvedActiveTheme.messageFontSize ?? 14;
  const msgFontWeight = resolvedActiveTheme.messageFontWeight ?? 400;
  const activePresavedWp =
    resolvedActiveTheme.wallpaperType === 'image'
      ? getPresavedWallpaperById(resolvedActiveTheme.wallpaperImageId)
      : null;
  const activeChatBgStyle: React.CSSProperties = activePresavedWp
    ? {
        background: activePresavedWp.background,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : resolvedActiveTheme.wallpaperType === 'image' && activeWallpaperUrl
    ? {
        backgroundImage: `url("${activeWallpaperUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : resolvedActiveTheme.wallpaperType === 'gradient' && resolvedActiveTheme.wallpaperColor
    ? { background: resolvedActiveTheme.wallpaperColor }
    : resolvedActiveTheme.wallpaperColor
    ? { backgroundColor: resolvedActiveTheme.wallpaperColor }
    : {};

  // Resolve chat theme wallpaper specifically for the active call (supports both group and 1-on-1 calls, even when viewing another chat)
  const activeCallChatId = activeCall?.chatId || activeCall?.ChatId || activeChat?.id || null;
  const resolvedCallTheme = useMemo(() => {
    return resolveChatTheme(activeCallChatId);
  }, [activeCallChatId, chatThemeRevision]);

  const [callWallpaperUrl, setCallWallpaperUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (
      resolvedCallTheme.wallpaperType === 'image' &&
      resolvedCallTheme.wallpaperImageId &&
      !resolvedCallTheme.wallpaperImageId.startsWith('preset_wp_')
    ) {
      getWallpaperImage(resolvedCallTheme.wallpaperImageId).then((url) => {
        if (alive) setCallWallpaperUrl(url);
      });
    } else {
      setCallWallpaperUrl(null);
    }
    return () => {
      alive = false;
    };
  }, [resolvedCallTheme.wallpaperType, resolvedCallTheme.wallpaperImageId]);

  const callPresavedWp =
    resolvedCallTheme.wallpaperType === 'image'
      ? getPresavedWallpaperById(resolvedCallTheme.wallpaperImageId)
      : null;
  const callChatBgStyle: React.CSSProperties = callPresavedWp
    ? {
        background: callPresavedWp.background,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : resolvedCallTheme.wallpaperType === 'image' && callWallpaperUrl
    ? {
        backgroundImage: `url("${callWallpaperUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : resolvedCallTheme.wallpaperType === 'gradient' && resolvedCallTheme.wallpaperColor
    ? { background: resolvedCallTheme.wallpaperColor }
    : resolvedCallTheme.wallpaperColor
    ? { backgroundColor: resolvedCallTheme.wallpaperColor }
    : { backgroundColor: isAppDark ? '#0B141A' : '#EFEAE2' };
  const rawCallAccent = (resolvedCallTheme.sentBubbleColor || chatThemeColor || '#00A884').trim();
  const callAccentColor = ['#111827', '#27272A', '#000000', '#0B141A'].includes(rawCallAccent.toUpperCase())
    ? '#25D366'
    : rawCallAccent;

  const activeCallRef = useRef<any | null>(null);
  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const localChatListRef = useRef<ChatRoom[]>([]);
  useEffect(() => {
    localChatListRef.current = localChatList;
  }, [localChatList]);

  const availablePersonsRef = useRef<any[]>([]);
  useEffect(() => {
    availablePersonsRef.current = availablePersons;
  }, [availablePersons]);

  const callStateRef = useRef<'idle' | 'ringing_outgoing' | 'ringing_incoming' | 'connected' | 'disconnected'>('idle');
  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    if (callState !== 'connected' || !activeCall) {
      setRemoteAudioLevels({});
      return;
    }

    const interval = setInterval(() => {
      const participants = activeCall.participants || activeCall.Participants || [];
      const newLevels: {[personId: number]: number[]} = {};
      
      participants.forEach((p: any) => {
        const pId = Number(p.personId || p.PersonId || p.id || p.Id);
        if (pId === Number(currentUserId)) return;
        
        const isParticipantMuted = p.isMuted !== undefined ? p.isMuted : p.IsMuted;
        if (isParticipantMuted) {
          newLevels[pId] = new Array(5).fill(4);
        } else {
          const speakingSeed = Math.random() > 0.15;
          const heights = Array.from({ length: 5 }, () => 
            speakingSeed ? Math.floor(Math.random() * 12) + 4 : 4
          );
          newLevels[pId] = heights;
        }
      });
      
      setRemoteAudioLevels(newLevels);
    }, 120);

    return () => clearInterval(interval);
  }, [callState, activeCall, currentUserId]);

  const getMessageTickColor = (msg: any, isLightBg = false) => {
    if (msg.error || msg.status === 'failed') return 'text-red-500';
    const unreadSentColor = isLightBg ? 'text-[#667781]' : 'text-white/60';
    const readBlueColor = 'text-[#53BDEB]';
    if (!activeChat) return msg.isMe ? unreadSentColor : 'text-zinc-400';

    // Always use freshest participants from localChatList so SignalR MessagesRead reflects immediately
    const freshChat =
      localChatList.find((c) => String(c.id) === String(activeChat.id)) || activeChat;
    const participants: any[] = freshChat.participants || activeChat.participants || [];
    const getReadTimestamp = (p: any): number => {
      const raw =
        p?.lastReadAt ||
        p?.LastReadAt ||
        p?.lastRead ||
        p?.LastRead ||
        p?.readAt ||
        p?.ReadAt;
      if (!raw) return 0;
      const ms = parseServerDate(raw).getTime();
      return Number.isFinite(ms) ? ms : 0;
    };

    const msgRawDate = msg.sentAt || msg.SentAt || msg.createdAt || msg.CreatedAt;
    const msgTime = msgRawDate ? parseServerDate(msgRawDate).getTime() : 0;

    if (msg.isMe) {
      const recipientParticipants = participants.filter(
        (p) => Number(p.personId ?? p.PersonId ?? p.id ?? p.Id) !== Number(currentUserId)
      );

      if (recipientParticipants.length === 0 || !msgTime) return unreadSentColor;

      const isGroupChat = Boolean(freshChat.isGroup || freshChat.IsGroup || activeChat.isGroup || activeChat.IsGroup);

      if (isGroupChat) {
        // Blue tick for this specific message only when every recipient has lastReadAt >= msgTime
        const allRead = recipientParticipants.every((p) => {
          const readMs = getReadTimestamp(p);
          return readMs > 0 && readMs >= msgTime;
        });
        return allRead ? readBlueColor : unreadSentColor;
      } else {
        const recipient = recipientParticipants[0];
        const readMs = getReadTimestamp(recipient);
        if (readMs <= 0) return unreadSentColor;
        return readMs >= msgTime ? readBlueColor : unreadSentColor;
      }
    } else {
      const myParticipant = participants.find(
        (p) => Number(p.personId ?? p.PersonId ?? p.id ?? p.Id) === Number(currentUserId)
      );
      const readMs = getReadTimestamp(myParticipant);
      if (readMs <= 0 || !msgTime) return 'text-zinc-400';
      return readMs >= msgTime ? readBlueColor : 'text-zinc-400';
    }
  };

  const resolveVoiceSenderInfo = (msg: any) => {
    const meDetails = getUserDetails();
    const myUid = Number(
      currentUserId ||
      currentUserIdRef.current ||
      meDetails?.personId ||
      meDetails?.PersonId ||
      meDetails?.id ||
      meDetails?.Id ||
      0
    );
    const rawSenderId =
      msg?.senderPersonId ??
      msg?.SenderPersonId ??
      msg?.senderId ??
      msg?.SenderId ??
      (msg?.isMe ? myUid : undefined);
    const targetSenderId =
      rawSenderId !== undefined && rawSenderId !== null && rawSenderId !== ''
        ? Number(rawSenderId)
        : -1;
    const senderP =
      targetSenderId > 0
        ? activeChat?.participants?.find(
            (p: any) => Number(p?.personId ?? p?.PersonId ?? p?.id ?? p?.Id) === targetSenderId
          )
        : undefined;
    const senderPersonDetails =
      targetSenderId > 0
        ? availablePersons.find((ap: any) => Number(ap?.id ?? ap?.Id) === targetSenderId)
        : undefined;
    const pickAvatar = (obj: any): string | undefined => {
      if (!obj || typeof obj !== 'object') return undefined;
      const val =
        obj.imageUrl ||
        obj.ImageUrl ||
        obj.profileImageUrl ||
        obj.ProfileImageUrl ||
        obj.profileImage ||
        obj.ProfileImage ||
        obj.imgUrl ||
        obj.ImgUrl ||
        obj.picture ||
        obj.Picture ||
        obj.photoUrl ||
        obj.PhotoUrl ||
        obj.avatarUrl ||
        obj.AvatarUrl ||
        obj.avatar ||
        obj.Avatar;
      return typeof val === 'string' && val.trim() ? val.trim() : undefined;
    };
    const avatarUrl = msg?.isMe
      ? pickAvatar(meDetails) || pickAvatar(senderPersonDetails) || pickAvatar(senderP)
      : pickAvatar(senderPersonDetails) ||
        pickAvatar(senderP) ||
        (!activeChat?.isGroup
          ? activeChat?.imageUrl ||
            activeChat?.ImageUrl ||
            activeChat?.partnerImageUrl ||
            activeChat?.imgUrl
          : undefined);
    const senderNameStr = String(
      msg?.isMe
        ? meDetails?.fullName ||
            meDetails?.FullName ||
            meDetails?.name ||
            meDetails?.Name ||
            `${meDetails?.firstName || meDetails?.FirstName || ''} ${meDetails?.lastName || meDetails?.LastName || ''}`.trim() ||
            'Me'
        : senderPersonDetails?.name ||
            senderPersonDetails?.Name ||
            senderP?.fullName ||
            senderP?.FullName ||
            senderP?.name ||
            msg?.senderName ||
            ''
    ).trim();
    const initials = senderNameStr
      ? senderNameStr
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('')
      : undefined;
    return { avatarUrl, initials };
  };

  const renderMsgAttachments = (msg: any) => {
    if (!msg.attachments || msg.attachments.length === 0) return null;
    const chatScope = activeChat?.id ? `chat:${activeChat.id}` : undefined;

    // Split attachments into media and non-media
    const mediaItems: any[] = [];
    const nonMediaItems: any[] = [];

    msg.attachments.forEach((att: any) => {
      const name = att.fileName || att.FileName || 'Attachment';
      const cType = (att.contentType || att.ContentType || '').toLowerCase();
      const typeVal = att.type !== undefined ? att.type : att.Type;

      const isAud = cType.includes('audio') ||
                    typeVal === MessageType.Audio ||
                    typeVal === 'Audio' ||
                    typeVal === 2 ||
                    (!cType.includes('video') && typeVal !== MessageType.Video && Boolean(name.toLowerCase().match(/\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/)));

      const isImg = !isAud && (
                    cType.includes('image') || 
                    typeVal === MessageType.Image || 
                    typeVal === 'Image' || 
                    typeVal === 1 ||
                    Boolean(name.toLowerCase().match(/\.(jpg|jpeg|png|gif|webp|svg|bmp)$/)));
                    
      const isVid = !isAud && !isImg && (
                    cType.includes('video') || 
                    typeVal === MessageType.Video || 
                    typeVal === 'Video' || 
                    typeVal === 3 || 
                    Boolean(name.toLowerCase().match(/\.(mp4|m4v|webm|mov|avi|mkv)$/)));

      if (isImg || isVid) {
        mediaItems.push({ ...att, isImg, isVid });
      } else {
        nonMediaItems.push(att);
      }
    });

    const renderedElements: React.ReactNode[] = [];

    // 1. Render Media Gallery if we have media items
    if (mediaItems.length > 0) {
      if (mediaItems.length === 1) {
        const att = mediaItems[0];
        const pointer = getAttachmentFilePointer(att);
        const name = att.fileName || att.FileName || 'Attachment';
        const cType = att.contentType || att.ContentType || '';
        
        if (att.isImg && pointer) {
          renderedElements.push(
            <div key="media-0" className="relative overflow-hidden rounded-[10px] max-w-full">
              <AuthImage 
                src={pointer}
                fileName={name}
                priority={FilePriority.CHAT_IMAGE}
                scope={chatScope}
                alt={name} 
                className="rounded-[10px] max-h-72 object-cover w-full cursor-pointer hover:opacity-95 transition-opacity min-h-[120px]" 
                onClick={() => handleOpenMediaPreview(mediaItems, 0)}
              />
            </div>
          );
        } else if (att.isVid && pointer) {
          renderedElements.push(
            <div
              key="media-0"
              onClick={(e) => e.stopPropagation()}
              className="relative overflow-hidden rounded-lg border border-black/10 bg-black max-w-full group/vid"
            >
              <WhatsAppVideoPlayer
                src={pointer}
                fileName={name}
                contentType={cType}
                priority={FilePriority.CHAT_AUDIO_VIDEO}
                scope={chatScope}
                compact
                className="rounded-lg"
              />
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenMediaPreview(mediaItems, 0);
                }}
                className="absolute top-2 right-2 z-30 p-1.5 rounded-lg bg-black/55 hover:bg-black/80 text-white opacity-85 sm:opacity-0 sm:group-hover/vid:opacity-100 transition-opacity cursor-pointer shadow-sm"
                title="Open preview"
                aria-label="Open video preview"
              >
                <Maximize2 size={13} />
              </button>
            </div>
          );
        }
      } else if (mediaItems.length === 2) {
        // Split the div into 2 columns
        renderedElements.push(
          <div key="media-gallery" className="grid grid-cols-2 gap-1 rounded-xl overflow-hidden w-full h-36 border border-black/10 shadow-sm bg-black/5">
            {mediaItems.map((att, idx) => {
              const pointer = getAttachmentFilePointer(att);
              const name = att.fileName || att.FileName || 'Attachment';
              const cType = att.contentType || att.ContentType || '';
              return (
                <div 
                  key={idx} 
                  className="relative h-full w-full cursor-pointer hover:opacity-90 transition-opacity bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center overflow-hidden"
                  onClick={() => handleOpenMediaPreview(mediaItems, idx)}
                >
                  {att.isImg ? (
                    <AuthImage src={pointer} fileName={name} priority={FilePriority.CHAT_IMAGE} scope={chatScope} alt={name} className="w-full h-full object-cover" />
                  ) : (
                    <AuthVideo src={pointer} fileName={name} contentType={cType} priority={FilePriority.CHAT_AUDIO_VIDEO} scope={chatScope} controls={false} className="w-full h-full object-cover" posterOverlay />
                  )}
                </div>
              );
            })}
          </div>
        );
      } else if (mediaItems.length === 3) {
        // 2 up, 1 below
        renderedElements.push(
          <div key="media-gallery" className="grid grid-cols-2 gap-1 rounded-xl overflow-hidden w-full border border-black/10 shadow-sm bg-black/5">
            {/* First 2 items in top row */}
            {mediaItems.slice(0, 2).map((att, idx) => {
              const pointer = getAttachmentFilePointer(att);
              const name = att.fileName || att.FileName || 'Attachment';
              const cType = att.contentType || att.ContentType || '';
              return (
                <div 
                  key={idx} 
                  className="h-24 cursor-pointer hover:opacity-90 transition-opacity bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center overflow-hidden"
                  onClick={() => handleOpenMediaPreview(mediaItems, idx)}
                >
                  {att.isImg ? (
                    <AuthImage src={pointer} fileName={name} priority={FilePriority.CHAT_IMAGE} scope={chatScope} alt={name} className="w-full h-full object-cover" />
                  ) : (
                    <AuthVideo src={pointer} fileName={name} contentType={cType} priority={FilePriority.CHAT_AUDIO_VIDEO} scope={chatScope} controls={false} className="w-full h-full object-cover" posterOverlay />
                  )}
                </div>
              );
            })}
            {/* 3rd item at the bottom takes full width (col-span-2) */}
            {(() => {
              const att = mediaItems[2];
              const pointer = getAttachmentFilePointer(att);
              const name = att.fileName || att.FileName || 'Attachment';
              const cType = att.contentType || att.ContentType || '';
              return (
                <div 
                  key={2} 
                  className="col-span-2 h-28 cursor-pointer hover:opacity-90 transition-opacity bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center overflow-hidden"
                  onClick={() => handleOpenMediaPreview(mediaItems, 2)}
                >
                  {att.isImg ? (
                    <AuthImage src={pointer} fileName={name} priority={FilePriority.CHAT_IMAGE} scope={chatScope} alt={name} className="w-full h-full object-cover" />
                  ) : (
                    <AuthVideo src={pointer} fileName={name} contentType={cType} priority={FilePriority.CHAT_AUDIO_VIDEO} scope={chatScope} controls={false} className="w-full h-full object-cover" posterOverlay />
                  )}
                </div>
              );
            })()}
          </div>
        );
      } else {
        // 4 or more: square layout of first 4, with overlay on the 4th
        const hasMore = mediaItems.length > 4;
        renderedElements.push(
          <div key="media-gallery" className="grid grid-cols-2 gap-1 rounded-xl overflow-hidden w-full border border-black/10 shadow-sm bg-black/5">
            {mediaItems.slice(0, 4).map((att, idx) => {
              const pointer = getAttachmentFilePointer(att);
              const name = att.fileName || att.FileName || 'Attachment';
              const cType = att.contentType || att.ContentType || '';
              const isLast = idx === 3;

              return (
                <div 
                  key={idx} 
                  className="h-24 relative cursor-pointer hover:opacity-90 transition-opacity bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center overflow-hidden"
                  onClick={() => handleOpenMediaPreview(mediaItems, idx)}
                >
                  {att.isImg ? (
                    <AuthImage src={pointer} fileName={name} priority={FilePriority.CHAT_IMAGE} scope={chatScope} alt={name} className="w-full h-full object-cover" />
                  ) : (
                    <AuthVideo src={pointer} fileName={name} contentType={cType} priority={FilePriority.CHAT_AUDIO_VIDEO} scope={chatScope} controls={false} className="w-full h-full object-cover" posterOverlay />
                  )}
                  
                  {isLast && hasMore && (
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center text-white font-extrabold text-lg tracking-wider">
                      +{mediaItems.length - 3}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      }
    }

    // 2. Render Non-Media Items (Audio, PDF, Files, etc.)
    nonMediaItems.forEach((att, idx) => {
      const pointer = getAttachmentFilePointer(att);
      const name = att.fileName || att.FileName || 'Attachment';
      const cType = (att.contentType || att.ContentType || '').toLowerCase();
      const typeVal = att.type !== undefined ? att.type : att.Type;

      const isAud = cType.includes('audio') || 
                    typeVal === MessageType.Audio || 
                    typeVal === 'Audio' || 
                    typeVal === 2 || 
                    name.toLowerCase().match(/\.(mp3|wav|ogg|m4a|aac|flac)$/);

      if (isAud) {
        const isLightBubble = msg.isMe ? sentBubbleIsLight : receivedBubbleIsLight;
        const { avatarUrl: senderAvatar, initials } = resolveVoiceSenderInfo(msg);
        renderedElements.push(
          <div key={`non-media-${idx}`} className="w-full mt-0.5">
            <AudioAttachmentPlayer
              mediaUrl={pointer}
              fileName={name}
              fileSize={att.fileSize || att.FileSize}
              isMe={msg.isMe}
              isLightBg={isLightBubble}
              avatarUrl={senderAvatar}
              senderInitials={initials}
              playedKey={`${msg.id}:${idx}:${pointer || name}`}
              scope={chatScope}
            />
          </div>
        );
      } else {
        renderedElements.push(
          <div 
            key={`non-media-${idx}`}
            className="flex items-center gap-2.5 p-2 bg-black/5 dark:bg-white/10 hover:bg-black/10 hover:dark:bg-white/15 rounded-xl border border-zinc-200/40 text-zinc-800 dark:text-zinc-100 transition-all text-xs w-full"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600 shrink-0">
              <FileText size={16} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold truncate text-zinc-800 dark:text-zinc-100">{name}</p>
              <p className="text-[10px] text-zinc-500">{att.fileSize || att.FileSize ? `${((att.fileSize || att.FileSize) / 1024).toFixed(1)} KB` : 'Document'}</p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                downloadAuthenticatedFile(pointer, name).catch(() => triggerToast('Download failed'));
              }}
              className="p-1.5 text-zinc-500 hover:text-[#53bdeb] dark:text-zinc-400 rounded-lg bg-white dark:bg-zinc-800 shadow-sm border border-zinc-200/50 hover:scale-105 transition-all cursor-pointer"
              title="Download File"
            >
              <Download size={12} />
            </button>
          </div>
        );
      }
    });

    return (
      <div className="flex flex-col gap-2 max-w-sm mt-1">
        {renderedElements}
      </div>
    );
  };

  const [typingUsers, setTypingUsers] = useState<{ [chatId: string]: { name: string, action: string }[] }>({});

  useEffect(() => {
    // WebSocket real-time event listeners
    const handleMessageSent = (msg: any) => {
      if (!msg) return;
      const chatIdStr = (msg.chatId || msg.ChatId)?.toString();
      if (!chatIdStr) return;

      const currentActive = activeChatRef.current;
      const currentUid = currentUserIdRef.current;

      const senderId = Number(msg.senderPersonId || msg.SenderPersonId);
      const isActivelyReadingChat =
        isViewActiveRef.current &&
        String(currentActive?.id || '') === chatIdStr &&
        (typeof document === 'undefined' || document.visibilityState === 'visible');

      if (senderId && senderId !== currentUid) {
        // Trigger incoming haptic vibration
        triggerHaptic('incoming');

        // Only mark as read when the user is actually viewing this exact chat
        if (isActivelyReadingChat) {
          markChatRead(chatIdStr);
        }

        setOnlineUsers(prev => {
          if (!prev.has(senderId)) {
            const next = new Set(prev);
            next.add(senderId);
            return next;
          }
          return prev;
        });
      }

      // Unpack nested SignalR DTO if wrapped inside result/data
      const unpacked =
        msg && typeof msg === 'object'
          ? (msg.result || msg.Result || msg.data || msg.Data || msg)
          : msg;
      if (!unpacked) return;

      const msgId = (unpacked.id ?? unpacked.Id ?? unpacked.messageId ?? unpacked.MessageId ?? '').toString();
      if (msgId) {
        signalRMsgIdsRef.current.add(msgId);
      }

      const rawSignalRDate =
        unpacked.sentAt ||
        unpacked.SentAt ||
        unpacked.createdAt ||
        unpacked.CreatedAt ||
        unpacked.sentDate ||
        unpacked.SentDate;
      const serverDate = parseServerDate(rawSignalRDate);
      const serverIso = serverDate.toISOString();
      const serverFormattedTime = serverDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      // 1. If this message is for the currently active chat, use SignalR details as the source of truth for BOTH sent & received
      if (currentActive && chatIdStr === currentActive.id) {
        const isMe = Number(unpacked.senderPersonId || unpacked.SenderPersonId) === Number(currentUid);
        const msgTypeRaw = unpacked.type !== undefined ? unpacked.type : unpacked.Type;
        const msgTypeStr = typeof msgTypeRaw === 'string' ? msgTypeRaw.trim().toLowerCase() : '';
        const signalRAttachments = unpacked.attachments || unpacked.Attachments || [];
        let resolvedType =
          msgTypeRaw === MessageType.Image || msgTypeStr === 'image' || msgTypeStr === '1' ? 'image' :
          msgTypeRaw === MessageType.Video || msgTypeStr === 'video' || msgTypeStr === '2' ? 'video' :
          msgTypeRaw === MessageType.Audio || msgTypeStr === 'audio' || msgTypeStr === '3' ? 'audio' :
          msgTypeRaw === MessageType.File || msgTypeStr === 'file' || msgTypeStr === '4' ? 'file' :
          'text';
        if (resolvedType === 'text' && signalRAttachments.length > 0) {
          const firstAtt = signalRAttachments[0];
          const firstType = (firstAtt?.contentType || firstAtt?.ContentType || '').toLowerCase();
          const firstName = (firstAtt?.fileName || firstAtt?.FileName || '').toLowerCase();
          if (firstType.includes('image') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/.test(firstName)) {
            resolvedType = 'image';
          } else if (firstType.includes('video') || /\.(mp4|m4v|webm|mov|avi|mkv)$/.test(firstName)) {
            resolvedType = 'video';
          } else if (firstType.includes('audio') || /\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/.test(firstName)) {
            resolvedType = 'audio';
          } else {
            resolvedType = 'file';
          }
        }
        const rawReplyId =
          unpacked.replyMessageId ??
          unpacked.ReplyMessageId ??
          unpacked.replyToMessageId ??
          unpacked.ReplyToMessageId ??
          unpacked.replyTo?.id ??
          unpacked.ReplyTo?.Id;
        const validReplyId = rawReplyId !== undefined && rawReplyId !== null && Number(rawReplyId) > 0 ? Number(rawReplyId) : undefined;

        const resolvedSignalRSenderId =
          Number(unpacked.senderPersonId ?? unpacked.SenderPersonId ?? unpacked.senderId ?? unpacked.SenderId ?? (isMe ? currentUid : 0)) || undefined;
        const mappedBase: any = {
          id: msgId || String(Date.now()),
          text: unpacked.content ?? unpacked.Content ?? '',
          time: serverFormattedTime,
          sentAt: serverIso,
          isMe,
          senderPersonId: resolvedSignalRSenderId,
          senderId: resolvedSignalRSenderId,
          senderName: unpacked.senderName || unpacked.SenderName || (isMe ? 'You' : 'Anonymous'),
          type: resolvedType,
          mediaUrl: signalRAttachments.length > 0 ? getAttachmentFilePointer(signalRAttachments[0]) : undefined,
          attachments: signalRAttachments,
          replyMessageId: validReplyId,
          replyToMessageId: validReplyId,
          replyTo: unpacked.replyTo || unpacked.ReplyTo,
          pending: false,
          status: 'sent'
        };

        prefetchChatMedia([mappedBase], currentActive.id);

        setMessages(prev => {
          const buildFinalMapped = (existing?: any) => {
            const fallbackReplyObj =
              !mappedBase.replyTo && validReplyId
                ? (existing?.replyTo || (() => {
                    const targetMsg = prev.find(p => String(p.id) === String(validReplyId));
                    const replySnippet = targetMsg ? (targetMsg.text || (targetMsg.type === 'image' ? '📷 Photo' : targetMsg.type === 'video' ? '🎥 Video' : targetMsg.type === 'audio' ? '🎤 Voice message' : '📎 Attachment')) : '';
                    return targetMsg ? { id: String(targetMsg.id), text: replySnippet, senderName: targetMsg.senderName } : undefined;
                  })())
                : mappedBase.replyTo;

            const preservedAttachments =
              signalRAttachments.length > 0
                ? signalRAttachments
                : (existing?.attachments && existing.attachments.length > 0 ? existing.attachments : []);
            const preservedType =
              mappedBase.type === 'text' && existing && existing.type && existing.type !== 'text' && preservedAttachments.length > 0
                ? existing.type
                : mappedBase.type;

            return {
              ...mappedBase,
              type: preservedType,
              attachments: preservedAttachments,
              replyTo: fallbackReplyObj,
              duration: preservedType === 'audio' ? (unpacked.duration ?? existing?.duration) : undefined,
              mediaUrl: mappedBase.mediaUrl ?? existing?.mediaUrl,
            };
          };

          if (msgId && prev.some(m => String(m.id) === msgId)) {
            const next = prev.map(m => (String(m.id) === msgId ? { ...buildFinalMapped(m), sentViaApi: false } : m));
            saveData(STORES.MESSAGES, { chatId: currentActive.id, list: next }).catch(() => {});
            return next;
          }

          if (isMe) {
            const mappedText = (mappedBase.text || '').trim();
            const signalRTs = parseServerDate(mappedBase.sentAt).getTime();

            // Tier 2: Reconcile against optimistic pending message
            const pendingIdx = prev.findIndex(m => {
              if (!m.pending || !m.isMe) return false;
              if (m.type === mappedBase.type) {
                return mappedBase.type !== 'text' || (m.text || '').trim() === mappedText;
              }
              if (
                mappedText &&
                (m.text || '').trim() === mappedText &&
                (m.type !== 'text' || (Array.isArray(m.attachments) && m.attachments.length > 0))
              ) {
                return true;
              }
              return false;
            });
            if (pendingIdx !== -1) {
              const matchedPending = prev[pendingIdx];
              const next = prev.map((m, idx) => (idx === pendingIdx ? { ...buildFinalMapped(matchedPending), sentViaApi: false } : m));
              saveData(STORES.MESSAGES, { chatId: currentActive.id, list: next }).catch(() => {});
              return next;
            }

            // Tier 3: Reconcile against recently HTTP-resolved own message to prevent SignalR double-logging
            let recentApiDupIdx = -1;
            for (let i = prev.length - 1; i >= Math.max(0, prev.length - 15); i--) {
              const m = prev[i];
              if (!m.isMe || m.pending || !m.sentViaApi) continue;
              const mTs = parseServerDate(m.sentAt).getTime();
              if (Math.abs(signalRTs - mTs) > 25000) continue;
              const sameText = (m.text || '').trim() === mappedText;
              const sameType = m.type === mappedBase.type;
              const mAttCount = Array.isArray(m.attachments) ? m.attachments.length : 0;
              const sAttCount = signalRAttachments.length;
              if ((sameType && sameText) || (sameText && mAttCount > 0 && (sAttCount === 0 || sAttCount === mAttCount))) {
                recentApiDupIdx = i;
                break;
              }
            }
            if (recentApiDupIdx !== -1) {
              const matchedApi = prev[recentApiDupIdx];
              const next = prev.map((m, idx) => (idx === recentApiDupIdx ? { ...buildFinalMapped(matchedApi), sentViaApi: false } : m));
              saveData(STORES.MESSAGES, { chatId: currentActive.id, list: next }).catch(() => {});
              return next;
            }

            // Suppress duplicate text-only SignalR echo matching an attachment caption just sent by this user
            if (mappedBase.type === 'text' && signalRAttachments.length === 0 && mappedText) {
              const hasMatchingRecentAttachment = prev.some(m => {
                if (!m.isMe) return false;
                const isAttachmentMsg = m.type !== 'text' || (Array.isArray(m.attachments) && m.attachments.length > 0);
                if (!isAttachmentMsg) return false;
                if ((m.text || '').trim() !== mappedText) return false;
                return Math.abs(signalRTs - parseServerDate(m.sentAt).getTime()) < 25000;
              });
              if (hasMatchingRecentAttachment) {
                return prev;
              }
            }
          }

          const next = [...prev, buildFinalMapped()];
          saveData(STORES.MESSAGES, { chatId: currentActive.id, list: next }).catch(() => {});
          return next;
        });

        setTimeout(() => scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight), 100);
      }

      // 2. Clear typing status for this sender now that they successfully sent a message
      const senderName = unpacked.senderName || unpacked.SenderName || '';
      if (senderName) {
        setTypingUsers(prev => {
          const current = prev[chatIdStr] || [];
          return { ...prev, [chatIdStr]: current.filter(n => n !== senderName) };
        });
      }

      // 3. Update the chat sidebar & IndexedDB cache from SignalR
      setLocalChatList(prevList => {
        let updatedItem: any = null;
        const msgSenderPersonId = Number(unpacked.senderPersonId || unpacked.SenderPersonId || 0);
        const nextList = prevList.map(c => {
          if (c.id === chatIdStr) {
            const nextUnread =
              msgSenderPersonId === Number(currentUid)
                ? (c.unread || 0)
                : isActivelyReadingChat
                ? 0
                : (c.unread || 0) + 1;
            updatedItem = {
              ...c,
              lastMessage: getDescriptiveLastMessage(unpacked),
              time: formatLastMessageTime(serverIso),
              unread: nextUnread,
              lastMessageSenderId: msgSenderPersonId,
              lastMessageSentAt: serverIso
            };
            saveData(STORES.CHATS, updatedItem).catch(() => {});
            return updatedItem;
          }
          return c;
        });
        if (updatedItem) {
          return [updatedItem, ...nextList.filter(c => c.id !== chatIdStr)];
        } else {
          const cidNum = parseInt(chatIdStr);
          if (!isNaN(cidNum)) {
            getChatById(cidNum).then(freshChat => {
              if (freshChat) {
                const formattedChat: any = {
                  id: freshChat.id.toString(),
                  name: freshChat.name || `Chat #${freshChat.id}`,
                  lastMessage: getDescriptiveLastMessage(unpacked),
                  time: formatLastMessageTime(serverIso),
                  unread: msgSenderPersonId === Number(currentUid) ? 0 : 1,
                  isGroup: !!freshChat.isGroup,
                  description: freshChat.description || '',
                  participants: freshChat.participants || [],
                  imageUrl: freshChat.imageUrl || freshChat.ImageUrl || freshChat.imgUrl || freshChat.ImgUrl || '',
                  lastMessageSenderId: msgSenderPersonId,
                  lastMessageSentAt: serverIso
                };
                setLocalChatList(curr => [formattedChat, ...curr.filter(c => c.id !== chatIdStr)]);
                saveData(STORES.CHATS, formattedChat).catch(() => {});
              }
            }).catch(() => {});
          }
        }
        return nextList;
      });
    };

    const handleMessageEdited = (msg: any) => {
      if (!msg) return;
      const chatIdStr = (msg.chatId || msg.ChatId)?.toString();
      if (!chatIdStr) return;

      const currentActive = activeChatRef.current;
      if (currentActive && chatIdStr === currentActive.id) {
        setMessages(prev => {
          const next = prev.map(m => {
            if (m.id === (msg.id || msg.Id).toString()) {
              return {
                ...m,
                text: msg.content || msg.Content || '',
                isEdited: true
              };
            }
            return m;
          });
          saveData(STORES.MESSAGES, { chatId: currentActive.id, list: next }).catch(() => {});
          return next;
        });
      }

      setLocalChatList(prevList => {
        return prevList.map(c => {
          if (c.id === chatIdStr) {
            const updated = {
              ...c,
              lastMessage: getDescriptiveLastMessage(msg) || c.lastMessage
            };
            saveData(STORES.CHATS, updated).catch(() => {});
            return updated;
          }
          return c;
        });
      });
    };

    const handleMessageDeleted = (pkg: any) => {
      if (!pkg) return;
      const chatIdStr = (pkg.chatId || pkg.ChatId)?.toString();
      const msgIdStr = (pkg.messageId || pkg.MessageId)?.toString();
      if (!chatIdStr || !msgIdStr) return;

      const currentActive = activeChatRef.current;
      if (currentActive && chatIdStr === currentActive.id) {
        setMessages(prev => {
          const next = prev.filter(m => m.id !== msgIdStr);
          saveData(STORES.MESSAGES, { chatId: currentActive.id, list: next }).catch(() => {});

          const latest = next[next.length - 1];
          const nextSummary = latest ? (getDescriptiveLastMessage(latest) || latest.text || 'No messages yet') : 'No messages yet';
          const nextSentAt = latest?.sentAt || latest?.SentAt;
          const nextSenderId = latest?.senderPersonId || latest?.SenderPersonId || (latest?.isMe ? currentUserIdRef.current : 0);

          setLocalChatList(prevList => prevList.map(c => {
            if (String(c.id) !== chatIdStr) return c;
            const updatedChat = {
              ...c,
              lastMessage: nextSummary,
              time: nextSentAt ? formatLastMessageTime(nextSentAt, c.time) : c.time,
              lastMessageSentAt: nextSentAt || c.lastMessageSentAt,
              lastMessageSenderId: nextSenderId || 0,
            };
            saveData(STORES.CHATS, updatedChat).catch(() => {});
            return updatedChat;
          }));

          return next;
        });
      }
    };

    const handleUserTyping = (dto: any) => {
      if (!dto) return;
      const chatIdStr = (dto.chatId || dto.ChatId)?.toString();
      if (!chatIdStr) return;

      const senderName = dto.senderName || dto.SenderName || "Someone";
      const currentUid = currentUserIdRef.current;
      const senderPersonId = dto.senderPersonId || dto.SenderPersonId || dto.personId || dto.PersonId;
      
      // Ignore typing broadcasts initiated by the logged in user themselves
      if (senderPersonId === currentUid) return;

      const action = dto.action || dto.Action || 'typing';

      // Play sound only if it's a new or changed typing action
      const prevTyping = typingUsers[chatIdStr] || [];
      const isNew = !prevTyping.some(t => t.name === senderName);
      if (isNew) {
        if (action.includes('recording')) {
          playNotificationSound('recording');
        } else {
          playNotificationSound('typingKeyStroke');
        }
      }

      setTypingUsers(prev => {
        const current = prev[chatIdStr] || [];
        const existing = current.find(t => t.name === senderName);
        if (existing) {
          if (existing.action === action) return prev;
          return { ...prev, [chatIdStr]: current.map(t => t.name === senderName ? { name: senderName, action } : t) };
        }
        return { ...prev, [chatIdStr]: [...current, { name: senderName, action }] };
      });

      // Clear after 5 seconds of inactivity
      setTimeout(() => {
        setTypingUsers(prev => {
          const current = prev[chatIdStr] || [];
          return { ...prev, [chatIdStr]: current.filter(t => t.name !== senderName) };
        });
      }, 5000);
    };

    const handleChatCreated = (chat: any) => {
      if (!chat) return;
      const chatIdStr = (chat.id || chat.Id).toString();
      setLocalChatList(prev => {
        if (prev.some(c => c.id === chatIdStr)) return prev;
        const mapped = {
          id: chatIdStr,
          name: chat.name || chat.Name || 'New Chat',
          lastMessage: getDescriptiveLastMessage(chat.lastMessage || chat.LastMessage) || 'Created chat',
          time: formatLastMessageTime(chat.lastMessage?.sentAt || chat.LastMessage?.SentAt || chat.createdAt || chat.CreatedAt),
          unread: chat.unreadCount || chat.UnreadCount || 0,
          isGroup: chat.isGroup || chat.IsGroup || false,
          description: chat.description || chat.Description || '',
          imgUrl: chat.imageUrl || chat.ImageUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop',
          participants: chat.participants || chat.Participants || [],
          lastMessageSentAt: parseServerDate(chat.lastMessage?.sentAt || chat.LastMessage?.SentAt || chat.createdAt || chat.CreatedAt).toISOString()
        };
        saveData(STORES.CHATS, mapped).catch(() => {});
        return [mapped, ...prev];
      });
      const parsedId = Number(chatIdStr);
      if (!isNaN(parsedId)) {
        void joinSignalRChatOnce(parsedId, { force: true });
      }
    };

    const handleGroupChatUpdated = (chat: any) => {
      if (!chat) return;
      const chatIdStr = (chat.id || chat.Id).toString();
      setLocalChatList(prev => {
        const next = prev.map(c => {
          if (c.id === chatIdStr) {
            const updated = {
              ...c,
              name: chat.name || chat.Name || c.name,
              description: chat.description || chat.Description || c.description,
              imgUrl: chat.imageUrl || chat.ImageUrl || c.imgUrl,
              participants: chat.participants || chat.Participants || c.participants
            };
            saveData(STORES.CHATS, updated).catch(() => {});
            return updated;
          }
          return c;
        });
        return next;
      });

      const currentActive = activeChatRef.current;
      if (currentActive && currentActive.id === chatIdStr) {
        setActiveChat(prev => {
          if (!prev) return null;
          return {
            ...prev,
            name: chat.name || chat.Name || prev.name,
            description: chat.description || chat.Description || prev.description,
            imgUrl: chat.imageUrl || chat.ImageUrl || prev.imgUrl,
            participants: chat.participants || chat.Participants || prev.participants
          };
        });
      }
    };

    const handleChatDeleted = (pkg: any) => {
      if (!pkg) return;
      const chatIdStr = (pkg.chatId || pkg.ChatId).toString();
      markChatUnjoined(Number(chatIdStr));
      setLocalChatList(prev => prev.filter(c => c.id !== chatIdStr));
      const currentActive = activeChatRef.current;
      if (currentActive && currentActive.id === chatIdStr) {
        setActiveChat(null);
      }
    };

    const handleParticipantsAdded = (pkg: any) => {
      if (!pkg) return;
      const list = Array.isArray(pkg) ? pkg : [pkg];
      if (list.length === 0) return;
      const chatIdStr = (list[0].chatId || list[0].ChatId).toString();
      const myPersonId = Number(currentUserIdRef.current || getCurrentPersonId());
      const wasCurrentUserAdded = myPersonId > 0 && list.some(
        (item: any) => Number(item?.personId ?? item?.PersonId) === myPersonId
      );
      if (wasCurrentUserAdded) {
        const parsedId = Number(chatIdStr);
        if (!isNaN(parsedId)) {
          void joinSignalRChatOnce(parsedId, { force: true });
        }
      }

      const updateList = (participants: any[]) => {
        const existing = participants || [];
        const added = list.filter(item => !existing.some(p => p.personId === (item.personId || item.PersonId)))
                          .map(item => ({
                             personId: item.personId || item.PersonId,
                             isAdmin: item.isAdmin || item.IsAdmin || false,
                             fullName: item.fullName || item.FullName || "",
                             profileImageUrl: item.profileImageUrl || item.ProfileImageUrl || null
                          }));
        return [...existing, ...added];
      };

      setLocalChatList(prev => {
        return prev.map(c => {
          if (c.id === chatIdStr) {
            const updated = {
              ...c,
              participants: updateList(c.participants)
            };
            saveData(STORES.CHATS, updated).catch(() => {});
            return updated;
          }
          return c;
        });
      });

      const currentActive = activeChatRef.current;
      if (currentActive && currentActive.id === chatIdStr) {
        setActiveChat(prev => {
          if (!prev) return null;
          return {
            ...prev,
            participants: updateList(prev.participants)
          };
        });
      }
    };

    const handleParticipantRemoved = (pkg: any) => {
      if (!pkg) return;
      const chatIdStr = (pkg.chatId || pkg.ChatId).toString();
      const pid = pkg.personId || pkg.PersonId;
      if (!chatIdStr || !pid) return;
      const myPersonId = Number(currentUserIdRef.current || getCurrentPersonId());
      if (myPersonId > 0 && Number(pid) === myPersonId) {
        markChatUnjoined(Number(chatIdStr));
      }

      const removePid = (participants: any[]) => {
        return (participants || []).filter(p => p.personId !== pid);
      };

      setLocalChatList(prev => {
        return prev.map(c => {
          if (c.id === chatIdStr) {
            const updated = {
              ...c,
              participants: removePid(c.participants)
            };
            saveData(STORES.CHATS, updated).catch(() => {});
            return updated;
          }
          return c;
        });
      });

      const currentActive = activeChatRef.current;
      if (currentActive && currentActive.id === chatIdStr) {
        setActiveChat(prev => {
          if (!prev) return null;
          return {
            ...prev,
            participants: removePid(prev.participants)
          };
        });
      }
    };

    const handleMessagesRead = (pkg: any) => {
      if (!pkg) return;
      const chatIdStr = (pkg.chatId || pkg.ChatId || "").toString();
      const pid = Number(pkg.personId || pkg.PersonId || 0);
      const readAtStr = pkg.readAt || pkg.ReadAt || pkg.lastReadAt || pkg.LastReadAt || pkg.lastRead || pkg.LastRead || new Date().toISOString();
      const currentUid = Number(currentUserIdRef.current);

      setLocalChatList(prev => {
        return prev.map(c => {
          if (c.id === chatIdStr) {
            let updatedUnread = c.unread;
            if (pid === currentUid) {
              updatedUnread = 0;
            }

            const updatedParticipants = (c.participants || []).map((p: any) => {
              const pIdNum = Number(p.personId || p.PersonId || p.id || p.Id || 0);
              
              if (pIdNum === pid) {
                return {
                  ...p,
                  lastReadAt: readAtStr,
                  LastReadAt: readAtStr
                };
              }
              return p;
            });

            const updatedChat = {
              ...c,
              unread: updatedUnread,
              participants: updatedParticipants,
              Participants: updatedParticipants
            };

            saveData(STORES.CHATS, updatedChat).catch(() => {});
            return updatedChat;
          }
          return c;
        });
      });

      setActiveChat(prev => {
        if (!prev || prev.id !== chatIdStr) return prev;
        
        const updatedParticipants = (prev.participants || []).map((p: any) => {
          const pIdNum = Number(p.personId || p.PersonId || p.id || p.Id || 0);
          
          if (pIdNum === pid) {
            return {
              ...p,
              lastReadAt: readAtStr,
              LastReadAt: readAtStr
            };
          }
          return p;
        });

        return {
          ...prev,
          participants: updatedParticipants,
          Participants: updatedParticipants
        };
      });
    };

    const extractPayload = (rawMsg: any) => {
      if (rawMsg && typeof rawMsg === 'object') {
        if ('result' in rawMsg && rawMsg.result) return rawMsg.result;
        if ('Result' in rawMsg && rawMsg.Result) return rawMsg.Result;
      }
      return rawMsg;
    };

    // Bind Hub connections
    const handleMessageSentWrapped = (...args: any[]) => { 
      console.log("[HOME_SIGNALR_EVENT: MessageSent]", ...args); 
      // If backend sends (user, message), the message is usually the object
      let msg = args[0];
      if (typeof args[0] === 'string' && args.length > 1 && typeof args[1] === 'object') {
        msg = args[1];
      }
      handleMessageSent(extractPayload(msg)); 
    };
    const handleReceiveMessageWrapped = (...args: any[]) => { 
      console.log("[HOME_SIGNALR_EVENT: ReceiveMessage]", ...args); 
      let msg = args[0];
      if (typeof args[0] === 'string' && args.length > 1 && typeof args[1] === 'object') {
        msg = args[1];
      }
      handleMessageSent(extractPayload(msg)); 
    };
    const handleMessageEditedWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: MessageEdited]", ...args); handleMessageEdited(extractPayload(args[0])); };
    const handleMessageDeletedWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: MessageDeleted]", ...args); handleMessageDeleted(extractPayload(args[0])); };
    const handleUserTypingWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: UserTyping]", ...args); handleUserTyping(extractPayload(args[0])); };
    const handleChatCreatedWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: ChatCreated]", ...args); handleChatCreated(extractPayload(args[0])); };
    const handleGroupChatUpdatedWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: GroupChatUpdated]", ...args); handleGroupChatUpdated(extractPayload(args[0])); };
    const handleChatDeletedWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: ChatDeleted]", ...args); handleChatDeleted(extractPayload(args[0])); };
    const handleParticipantsAddedWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: ParticipantsAdded]", ...args); handleParticipantsAdded(extractPayload(args[0])); };
    const handleParticipantRemovedWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: ParticipantRemoved]", ...args); handleParticipantRemoved(extractPayload(args[0])); };
    const handleMessagesReadWrapped = (...args: any[]) => { console.log("[HOME_SIGNALR_EVENT: MessagesRead]", ...args); handleMessagesRead(extractPayload(args[0])); };
    const handleUpdateChatWrapped = (...args: any[]) => {
      console.log("[HOME_SIGNALR_EVENT: UpdateChat]", ...args);
      if (!args || args.length === 0) return;

      let eventName = "";
      let payload: any = null;

      if (typeof args[0] === 'string') {
        eventName = args[0];
        if (args.length >= 3) {
          payload = extractPayload(args[2]) || extractPayload(args[1]);
        } else if (args.length === 2) {
          payload = extractPayload(args[1]);
        }
      } else if (typeof args[0] === 'object' && args[0] !== null) {
        payload = extractPayload(args[0]);
        eventName = payload?.eventName || payload?.EventName || payload?.type || payload?.Type || "";
      }

      if (eventName === "GroupChatCreated" || eventName === "ChatCreated") {
        if (payload) {
          handleChatCreated(payload);
        }
      } else if (eventName === "MessagesRead") {
        handleMessagesRead(payload);
      } else if (eventName === "MessageDeleted") {
        handleMessageDeleted(payload);
      } else if (eventName === "DeviceCallHandler") {
        handleDeviceCallHandler(payload);
      } else if (eventName === "IncomingCall") {
        const callDto = payload;
        console.log("[SignalR Event: UpdateChat] IncomingCall received:", callDto);
        if (callDto) {
          const incomingId = Number(callDto.id || callDto.Id || 0);
          if (incomingId > 0 && (endedCallIdsRef.current.has(incomingId) || otherDeviceHandledCallIdsRef.current.has(incomingId))) {
            updateCallInLogs(callDto);
            return;
          }
          const currentUid = getCurrentPersonId();
          const isCaller = Number(callDto.callerPersonId || callDto.CallerPersonId) === currentUid;
          ensureChatGroupJoined(callDto.chatId || callDto.ChatId);
          if (idleResetTimerRef.current) {
            clearTimeout(idleResetTimerRef.current);
            idleResetTimerRef.current = null;
          }
          if (!isCaller) {
            setIncomingCall(callDto);
            setActiveCall(callDto);
            setCallState('ringing_incoming');
            startRinging();
            triggerHaptic('incoming');
          } else {
            if (callStateRef.current === 'idle' || callStateRef.current === 'disconnected') {
              setActiveCall(callDto);
              setCallState('ringing_outgoing');
            }
          }
          markCallConfirmedBySignalR(callDto);
          updateCallInLogs(callDto);
        }
      } else if (eventName === "CallAccepted") {
        const callDto = payload;
        console.log("[SignalR Event: UpdateChat] CallAccepted received:", callDto);
        if (callDto) {
          const currentUid = getCurrentPersonId();
          const isCaller = Number(callDto.callerPersonId || callDto.CallerPersonId) === currentUid;
          const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
          const incomingId = Number(callDto.id || callDto.Id || 0);
          if (incomingId > 0 && (endedCallIdsRef.current.has(incomingId) || otherDeviceHandledCallIdsRef.current.has(incomingId))) {
            updateCallInLogs(callDto);
            return;
          }
          if (activeId && incomingId && activeId !== incomingId) {
            updateCallInLogs(callDto);
            return;
          }
          if (!activeId && !isCaller && (callStateRef.current === 'idle' || callStateRef.current === 'disconnected')) {
            updateCallInLogs(callDto);
            return;
          }
          const wasAlreadyConnected = callStateRef.current === 'connected';
          setActiveCall((prev: any) => mergeIncomingCallState(prev, callDto));
          setCallState('connected');
          if (!wasAlreadyConnected) {
            stopRinging();
            playCallConnectSound();
            setCallDuration(0);
            if (callTimerRef.current) clearInterval(callTimerRef.current);
            callTimerRef.current = setInterval(() => {
              setCallDuration(prev => prev + 1);
            }, 1000);
            if (isCaller) {
              invokeCallHub("ToggleCallItems", {
                callId: incomingId,
                chatId: parseInt(callDto.chatId || callDto.ChatId),
                personId: currentUid,
                isMuted: isMutedRef.current,
                isCameraEnabled: isCameraEnabledRef.current,
                isSharing: isScreenSharingRef.current,
                CallId: incomingId,
                ChatId: parseInt(callDto.chatId || callDto.ChatId),
                PersonId: currentUid,
                IsMuted: isMutedRef.current,
                IsCameraEnabled: isCameraEnabledRef.current,
                IsSharing: isScreenSharingRef.current
              });
            }
          }
          markCallConfirmedBySignalR(callDto);
          setTimeout(() => {
            const cDto = activeCallRef.current || callDto;
            const cId = Number(cDto?.id || cDto?.Id || incomingId || 0);
            if (cId <= 0 || endedCallIdsRef.current.has(cId) || acceptInProgressCallIdRef.current === cId) return;
            const isVid = isVideoCallFlag(cDto);
            if (!liveKitRoomRef.current && !liveKitConnectingRef.current && liveKitCallIdRef.current === null && signalRConfirmedCallIdsRef.current.has(cId)) {
              void joinLiveKitForCall(cDto, isVid);
            } else if (liveKitRoomRef.current) {
              void syncLiveKitParticipants(cId);
            }
          }, 200);
          updateCallInLogs(callDto);
        }
      } else if (eventName === "CallParticipantJoined" || eventName === "CallParticipantConnected") {
        const callDto = payload;
        logLK('info', `SignalR ${eventName} received`, { callId: callDto?.id || callDto?.Id });
        if (callDto) {
          const incomingId = Number(callDto.id || callDto.Id || 0);
          if (incomingId > 0 && (endedCallIdsRef.current.has(incomingId) || otherDeviceHandledCallIdsRef.current.has(incomingId))) {
            updateCallInLogs(callDto);
            return;
          }
          const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
          if (activeId && incomingId && activeId !== incomingId) {
            updateCallInLogs(callDto);
            return;
          }
          setActiveCall((prev: any) => mergeIncomingCallState(prev, callDto));
          markCallConfirmedBySignalR(callDto);
          updateCallInLogs(callDto);
          setTimeout(() => {
            const cId = Number(callDto.id || callDto.Id || activeCallRef.current?.id || activeCallRef.current?.Id || 0);
            if (cId <= 0 || endedCallIdsRef.current.has(cId) || acceptInProgressCallIdRef.current === cId) return;
            if (liveKitRoomRef.current) {
              void syncLiveKitParticipants(cId);
            } else if (!liveKitConnectingRef.current && liveKitCallIdRef.current === null && signalRConfirmedCallIdsRef.current.has(cId)) {
              const isVid = isVideoCallFlag(activeCallRef.current || callDto);
              void joinLiveKitForCall(activeCallRef.current || callDto, isVid);
            }
          }, 200);
        }
      } else if (eventName === "CallParticipantLeft" || eventName === "ParticipantLeft") {
        console.log(`[SignalR Event: UpdateChat] Participant Left received (${eventName}):`, payload);
        if (payload) {
          handleParticipantLeftDirect(payload);
        }
      } else if (eventName === "CallRejected") {
        const rejectDto = payload;
        console.log("[SignalR Event: UpdateChat] CallRejected received:", rejectDto);
        if (rejectDto) {
          const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
          const rejectCallId = Number(rejectDto.callId || rejectDto.CallId || rejectDto.id || rejectDto.Id || 0);
          if (activeId && rejectCallId && activeId !== rejectCallId) {
            updateCallInLogs(rejectDto);
            return;
          }
          const personId = rejectDto.personId || rejectDto.PersonId;
          const callStatus = rejectDto.callStatus || rejectDto.CallStatus || rejectDto.status || rejectDto.Status;
          const savedCall = activeCallRef.current;
          if (Number(personId) === Number(currentUserIdRef.current) || callStatus === 3 || callStatus === 5 || callStatus === 'Ended' || callStatus === 'Rejected') {
            cleanupActiveCall();
          } else {
            const actCall = activeCallRef.current;
            if (actCall && !actCall.isGroup && !actCall.IsGroup) {
              cleanupActiveCall();
            } else {
              setActiveCall((prev: any) => {
                if (!prev) return null;
                const participants = (prev.participants || []).map((p: any) => {
                  const pId = p.personId || p.PersonId;
                  if (Number(pId) === Number(personId)) {
                    return { ...p, status: 2 }; 
                  }
                  return p;
                });
                return { ...prev, participants: participants, Participants: participants };
              });
            }
          }
          updateCallInLogs(rejectDto, savedCall);
        }
      } else if (eventName === "CallEnded") {
        console.log("[SignalR Event: UpdateChat] CallEnded received");
        const callDto = payload;
        const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
        const endedId = Number(callDto?.id || callDto?.Id || callDto?.callId || callDto?.CallId || 0);
        if (activeId && endedId && activeId !== endedId) {
          endedCallIdsRef.current.add(endedId);
          updateCallInLogs(callDto);
          return;
        }
        const savedCall = activeCallRef.current;
        cleanupActiveCall();
        updateCallInLogs(callDto || savedCall, savedCall);
      } else if (eventName === "CallTimedOut") {
        console.log("[SignalR Event: UpdateChat] CallTimedOut received");
        const callDto = payload;
        const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
        const timedOutId = Number(callDto?.id || callDto?.Id || callDto?.callId || callDto?.CallId || 0);
        if (activeId && timedOutId && activeId !== timedOutId) {
          endedCallIdsRef.current.add(timedOutId);
          updateCallInLogs(callDto);
          return;
        }
        const savedCall = activeCallRef.current;
        cleanupActiveCall();
        updateCallInLogs(callDto || savedCall, savedCall);
      } else if (eventName === "ToggleCallItems" || eventName === "CallItemsToggled") {
        handleToggleCallItemsWrapped(payload);
      } else if (payload && (payload.eventName === "MessagesRead" || payload.EventName === "MessagesRead" || payload.chatId)) {
        handleMessagesRead(payload);
      } else if (payload && (payload.eventName === "MessageDeleted" || payload.EventName === "MessageDeleted" || payload.isDeleted || payload.IsDeleted)) {
        handleMessageDeleted(payload);
      }
    };
    const handleDeviceCallHandler = (payload: any) => {
      console.log("[HOME_SIGNALR_EVENT: DeviceCallHandler]", payload);
      const dto = extractPayload(payload);
      if (!dto || typeof dto !== 'object') return;

      const callId = Number(dto.callId ?? dto.CallId ?? 0);
      const chatId = Number(dto.chatId ?? dto.ChatId ?? 0);
      const personId = Number(dto.personId ?? dto.PersonId ?? 0);
      const incomingSessionId = String(dto.sessionId ?? dto.SessionId ?? '').trim();
      const incomingBrowserId = String(dto.browserId ?? dto.BrowserId ?? '').trim();

      const myPersonId = getCurrentPersonId();
      if (personId > 0 && myPersonId > 0 && personId !== myPersonId) {
        return;
      }

      const { sessionId: currentSessionId, browserId: currentBrowserId } = getCurrentDeviceCallSessionIds();
      const isMatchingDeviceSession =
        Boolean(incomingSessionId) &&
        Boolean(incomingBrowserId) &&
        incomingSessionId === currentSessionId &&
        incomingBrowserId === currentBrowserId;

      if (!isMatchingDeviceSession) {
        logLK('info', 'DeviceCallHandler session/browser mismatch — not handling call on this device', {
          callId,
          chatId,
          incomingSessionId,
          incomingBrowserId,
          currentSessionId,
          currentBrowserId,
        });
        dismissCallHandledByOtherDevice(callId, chatId);
      }
    };

    const handleIncomingCallDirect = (payload: any) => {
      console.log("[HOME_SIGNALR_EVENT: IncomingCall Direct]", payload);
      const callDto = extractPayload(payload);
      if (!callDto) return;
      const incomingId = Number(callDto.id || callDto.Id || 0);
      if (incomingId > 0 && (endedCallIdsRef.current.has(incomingId) || otherDeviceHandledCallIdsRef.current.has(incomingId))) {
        updateCallInLogs(callDto);
        return;
      }
      const currentUid = getCurrentPersonId();
      const isCaller = Number(callDto.callerPersonId || callDto.CallerPersonId) === currentUid;
      ensureChatGroupJoined(callDto.chatId || callDto.ChatId);
      if (idleResetTimerRef.current) {
        clearTimeout(idleResetTimerRef.current);
        idleResetTimerRef.current = null;
      }
      if (!isCaller) {
        setIncomingCall(callDto);
        setActiveCall(callDto);
        setCallState('ringing_incoming');
        startRinging();
        triggerHaptic('incoming');
      } else {
        if (callStateRef.current === 'idle' || callStateRef.current === 'disconnected') {
          setActiveCall(callDto);
          setCallState('ringing_outgoing');
        }
      }
      markCallConfirmedBySignalR(callDto);
      updateCallInLogs(callDto);
    };

    const handleCallAcceptedDirect = (payload: any) => {
      console.log("[HOME_SIGNALR_EVENT: CallAccepted Direct]", payload);
      const callDto = extractPayload(payload);
      if (!callDto) return;
      const currentUid = getCurrentPersonId();
      const isCaller = Number(callDto.callerPersonId || callDto.CallerPersonId) === currentUid;
      const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
      const incomingId = Number(callDto.id || callDto.Id || 0);
      if (incomingId > 0 && (endedCallIdsRef.current.has(incomingId) || otherDeviceHandledCallIdsRef.current.has(incomingId))) {
        updateCallInLogs(callDto);
        return;
      }
      if (activeId && incomingId && activeId !== incomingId) {
        updateCallInLogs(callDto);
        return;
      }
      if (!activeId && !isCaller && (callStateRef.current === 'idle' || callStateRef.current === 'disconnected')) {
        updateCallInLogs(callDto);
        return;
      }
      const wasAlreadyConnected = callStateRef.current === 'connected';
      setActiveCall((prev: any) => mergeIncomingCallState(prev, callDto));
      setCallState('connected');
      if (!wasAlreadyConnected) {
        stopRinging();
        playCallConnectSound();
        setCallDuration(0);
        if (callTimerRef.current) clearInterval(callTimerRef.current);
        callTimerRef.current = setInterval(() => {
          setCallDuration(prev => prev + 1);
        }, 1000);
        if (isCaller) {
          invokeCallHub("ToggleCallItems", {
            callId: incomingId,
            chatId: parseInt(callDto.chatId || callDto.ChatId),
            personId: currentUid,
            isMuted: isMutedRef.current,
            isCameraEnabled: isCameraEnabledRef.current,
            isSharing: isScreenSharingRef.current,
            CallId: incomingId,
            ChatId: parseInt(callDto.chatId || callDto.ChatId),
            PersonId: currentUid,
            IsMuted: isMutedRef.current,
            IsCameraEnabled: isCameraEnabledRef.current,
            IsSharing: isScreenSharingRef.current
          });
        }
      }
      markCallConfirmedBySignalR(callDto);
      setTimeout(() => {
        const cDto = activeCallRef.current || callDto;
        const cId = Number(cDto?.id || cDto?.Id || incomingId || 0);
        if (cId <= 0 || endedCallIdsRef.current.has(cId) || acceptInProgressCallIdRef.current === cId) return;
        const isVid = isVideoCallFlag(cDto);
        if (!liveKitRoomRef.current && !liveKitConnectingRef.current && liveKitCallIdRef.current === null && signalRConfirmedCallIdsRef.current.has(cId)) {
          void joinLiveKitForCall(cDto, isVid);
        } else if (liveKitRoomRef.current) {
          void syncLiveKitParticipants(cId);
        }
      }, 200);
      updateCallInLogs(callDto);
    };

    const handleParticipantLeftDirect = (payload: any) => {
      console.log("[HOME_SIGNALR_EVENT: ParticipantLeft Direct]", payload);
      const callDto = extractPayload(payload);
      if (!callDto) return;

      const currentUserId = Number(currentUserIdRef.current);
      const leftPersonId = callDto.personId || callDto.PersonId || callDto.participantPersonId || callDto.ParticipantPersonId || callDto.leftPersonId || callDto.LeftPersonId;
      const currentStatus = callDto.status !== undefined ? callDto.status : callDto.Status;
      const savedCall = activeCallRef.current;

      // Clean up remote media elements for the participant who left
      if (leftPersonId) {
        cleanupRemoteParticipantMedia(Number(leftPersonId));
      }

      // Only tear down the call if the current user left or the backend explicitly marked the call Ended
      if ((leftPersonId && Number(leftPersonId) === currentUserId) || currentStatus === 3 || currentStatus === 'Ended') {
        cleanupActiveCall();
        updateCallInLogs(callDto, savedCall);
        return;
      }

      // Keep the call active for remaining participants; filter out only the participant who left
      setActiveCall((prev: any) => {
        if (!prev) return null;

        const incomingList = callDto.participants || callDto.Participants || [];
        const existingList = prev.participants || prev.Participants || [];
        const baseList = incomingList.length > 0 ? incomingList : existingList;

        const updatedParticipants = baseList.filter((p: any) => {
          const pId = p.personId || p.PersonId || p.id || p.Id;
          const pStatus = p.status !== undefined ? p.status : p.Status;
          if (leftPersonId && Number(pId) === Number(leftPersonId)) return false;
          if (pStatus === 2 || pStatus === 'Left' || pStatus === 'Rejected' || pStatus === 'Disconnected') return false;
          return true;
        });

        return {
          ...prev,
          ...callDto,
          participants: updatedParticipants,
          Participants: updatedParticipants
        };
      });

      updateCallInLogs(callDto, savedCall);
    };

    const handleCallRejectedDirect = (payload: any) => {
      console.log("[HOME_SIGNALR_EVENT: CallRejected Direct]", payload);
      const rejectDto = extractPayload(payload);
      if (!rejectDto) return;
      const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
      const rejectCallId = Number(rejectDto.callId || rejectDto.CallId || rejectDto.id || rejectDto.Id || 0);
      if (activeId && rejectCallId && activeId !== rejectCallId) {
        updateCallInLogs(rejectDto);
        return;
      }
      const personId = rejectDto.personId || rejectDto.PersonId;
      const callStatus = rejectDto.callStatus || rejectDto.CallStatus || rejectDto.status || rejectDto.Status;
      const savedCall = activeCallRef.current;
      if (Number(personId) === Number(currentUserIdRef.current) || callStatus === 3 || callStatus === 5 || callStatus === 'Ended' || callStatus === 'Rejected') {
        cleanupActiveCall();
      } else {
        const actCall = activeCallRef.current;
        if (actCall && !actCall.isGroup && !actCall.IsGroup) {
          cleanupActiveCall();
        } else {
          setActiveCall((prev: any) => {
            if (!prev) return null;
            const participants = (prev.participants || []).map((p: any) => {
              const pId = p.personId || p.PersonId;
              if (Number(pId) === Number(personId)) {
                return { ...p, status: 2 }; 
              }
              return p;
            });
            return { ...prev, participants: participants, Participants: participants };
          });
        }
      }
      updateCallInLogs(rejectDto, savedCall);
    };

    const handleCallEndedDirect = (payload: any) => {
      console.log("[HOME_SIGNALR_EVENT: CallEnded Direct]", payload);
      const callDto = extractPayload(payload);
      const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
      const endedId = Number(callDto?.id || callDto?.Id || callDto?.callId || callDto?.CallId || 0);
      if (activeId && endedId && activeId !== endedId) {
        endedCallIdsRef.current.add(endedId);
        updateCallInLogs(callDto);
        return;
      }
      const savedCall = activeCallRef.current;
      cleanupActiveCall();
      updateCallInLogs(callDto || savedCall, savedCall);
    };

    const handleCallTimedOutDirect = (payload: any) => {
      console.log("[HOME_SIGNALR_EVENT: CallTimedOut Direct]", payload);
      const callDto = extractPayload(payload);
      const activeId = Number(activeCallRef.current?.id || activeCallRef.current?.Id || 0);
      const timedOutId = Number(callDto?.id || callDto?.Id || callDto?.callId || callDto?.CallId || 0);
      if (activeId && timedOutId && activeId !== timedOutId) {
        endedCallIdsRef.current.add(timedOutId);
        updateCallInLogs(callDto);
        return;
      }
      const savedCall = activeCallRef.current;
      cleanupActiveCall();
      updateCallInLogs(callDto || savedCall, savedCall);
    };
    const handleUserOnlineWrapped = (...args: any[]) => {
      console.log("[HOME_SIGNALR_EVENT: UserOnline]", ...args);
      const personId = Number(extractPayload(args[0]));
      if (!isNaN(personId)) {
        setOnlineUsers(prev => {
          const next = new Set(prev);
          next.add(personId);
          return next;
        });
      }
    };

    const handleToggleCallItemsWrapped = (dto: any) => {
      const payload = extractPayload(dto);
      const personId = payload.personId || payload.PersonId || payload.personIdToggled || 0;
      const isMuted = payload.isMuted !== undefined ? payload.isMuted : payload.IsMuted;
      const isCameraEnabled = payload.isCameraEnabled !== undefined ? payload.isCameraEnabled : payload.IsCameraEnabled;
      const isSharing = payload.isSharing !== undefined ? payload.isSharing : payload.IsSharing;
      console.log(`[SignalR Event] Call items toggled by ${personId}: Muted=${isMuted}, Camera=${isCameraEnabled}, Sharing=${isSharing}`);
      
      // Only sync local UI state from SignalR echoes when LiveKit isn't actively connected (avoids stale race flip-flops)
      if (
        Number(personId) === Number(currentUserIdRef.current) &&
        (!liveKitRoomRef.current || liveKitRoomRef.current.state !== ConnectionState.Connected)
      ) {
        if (typeof isMuted === 'boolean') setIsMuted(isMuted);
        if (typeof isCameraEnabled === 'boolean') setIsCameraEnabled(isCameraEnabled);
        if (typeof isSharing === 'boolean') setIsScreenSharing(isSharing);
      }

      setActiveCall((prev: any) => {
        if (!prev) return null;
        const room = liveKitRoomRef.current;
        const participants = (prev.participants || []).map((p: any) => {
          if (Number(p.personId || p.PersonId) === Number(personId)) {
            let effMuted = typeof isMuted === 'boolean' ? isMuted : p.isMuted;
            let effCam = typeof isCameraEnabled === 'boolean' ? isCameraEnabled : p.isCameraEnabled;
            let effShare = typeof isSharing === 'boolean' ? isSharing : p.isSharing;
            // LiveKit's actual published track state is authoritative for connected remote peers
            if (room && room.state === ConnectionState.Connected && Number(personId) !== Number(currentUserIdRef.current)) {
              room.remoteParticipants.forEach((rp) => {
                if (getStablePersonIdForIdentity(rp.identity) === Number(personId)) {
                  const st = getParticipantMediaState(rp);
                  if (st.hasSubscribedAudio) effMuted = st.isMuted;
                  if (st.hasSubscribedVideo) effCam = st.isCameraEnabled;
                  if (st.isSharing) effShare = true;
                }
              });
            }
            return { 
              ...p, 
              isMuted: effMuted, 
              isCameraEnabled: effCam, 
              isSharing: effShare,
              IsMuted: effMuted,
              IsCameraEnabled: effCam,
              IsSharing: effShare
            };
          }
          return p;
        });
        const updatedCall = { ...prev, participants, Participants: participants };
        updateCallInLogs(updatedCall);
        return updatedCall;
      });
    };

    homeSecurityHubConnection.on("MessageSent", handleMessageSentWrapped);
    homeSecurityHubConnection.on("ReceiveMessage", handleReceiveMessageWrapped);
    homeSecurityHubConnection.on("MessageEdited", handleMessageEditedWrapped);
    homeSecurityHubConnection.on("MessageDeleted", handleMessageDeletedWrapped);
    homeSecurityHubConnection.on("UserTyping", handleUserTypingWrapped);
    homeSecurityHubConnection.on("ChatCreated", handleChatCreatedWrapped);
    homeSecurityHubConnection.on("GroupChatCreated", handleChatCreatedWrapped);
    homeSecurityHubConnection.on("GroupChatUpdated", handleGroupChatUpdatedWrapped);
    homeSecurityHubConnection.on("ChatDeleted", handleChatDeletedWrapped);
    homeSecurityHubConnection.on("ParticipantsAdded", handleParticipantsAddedWrapped);
    homeSecurityHubConnection.on("ParticipantRemoved", handleParticipantRemovedWrapped);
    homeSecurityHubConnection.on("MessagesRead", handleMessagesReadWrapped);
    homeSecurityHubConnection.on("UpdateChat", handleUpdateChatWrapped);
    homeSecurityHubConnection.on("IncomingCall", handleIncomingCallDirect);
    homeSecurityHubConnection.on("CallAccepted", handleCallAcceptedDirect);
    homeSecurityHubConnection.on("CallParticipantJoined", handleCallAcceptedDirect);
    homeSecurityHubConnection.on("CallParticipantConnected", handleCallAcceptedDirect);
    homeSecurityHubConnection.on("CallParticipantLeft", handleParticipantLeftDirect);
    homeSecurityHubConnection.on("ParticipantLeft", handleParticipantLeftDirect);
    homeSecurityHubConnection.on("CallRejected", handleCallRejectedDirect);
    homeSecurityHubConnection.on("CallEnded", handleCallEndedDirect);
    homeSecurityHubConnection.on("CallTimedOut", handleCallTimedOutDirect);
    homeSecurityHubConnection.on("UserOnline", handleUserOnlineWrapped);
    homeSecurityHubConnection.on("ToggleCallItems", handleToggleCallItemsWrapped);
    homeSecurityHubConnection.on("CallItemsToggled", handleToggleCallItemsWrapped);
    homeSecurityHubConnection.on("DeviceCallHandler", handleDeviceCallHandler);
    homeSecurityHubConnection.on("deviceCallHandler", handleDeviceCallHandler);

    return () => {
      homeSecurityHubConnection.off("MessageSent", handleMessageSentWrapped);
      homeSecurityHubConnection.off("ReceiveMessage", handleReceiveMessageWrapped);
      homeSecurityHubConnection.off("MessageEdited", handleMessageEditedWrapped);
      homeSecurityHubConnection.off("MessageDeleted", handleMessageDeletedWrapped);
      homeSecurityHubConnection.off("UserTyping", handleUserTypingWrapped);
      homeSecurityHubConnection.off("ChatCreated", handleChatCreatedWrapped);
      homeSecurityHubConnection.off("GroupChatCreated", handleChatCreatedWrapped);
      homeSecurityHubConnection.off("GroupChatUpdated", handleGroupChatUpdatedWrapped);
      homeSecurityHubConnection.off("ChatDeleted", handleChatDeletedWrapped);
      homeSecurityHubConnection.off("ParticipantsAdded", handleParticipantsAddedWrapped);
      homeSecurityHubConnection.off("ParticipantRemoved", handleParticipantRemovedWrapped);
      homeSecurityHubConnection.off("MessagesRead", handleMessagesReadWrapped);
      homeSecurityHubConnection.off("UpdateChat", handleUpdateChatWrapped);
      homeSecurityHubConnection.off("IncomingCall", handleIncomingCallDirect);
      homeSecurityHubConnection.off("CallAccepted", handleCallAcceptedDirect);
      homeSecurityHubConnection.off("CallParticipantJoined", handleCallAcceptedDirect);
      homeSecurityHubConnection.off("CallParticipantConnected", handleCallAcceptedDirect);
      homeSecurityHubConnection.off("CallParticipantLeft", handleParticipantLeftDirect);
      homeSecurityHubConnection.off("ParticipantLeft", handleParticipantLeftDirect);
      homeSecurityHubConnection.off("CallRejected", handleCallRejectedDirect);
      homeSecurityHubConnection.off("CallEnded", handleCallEndedDirect);
      homeSecurityHubConnection.off("CallTimedOut", handleCallTimedOutDirect);
      homeSecurityHubConnection.off("UserOnline", handleUserOnlineWrapped);
      homeSecurityHubConnection.off("ToggleCallItems", handleToggleCallItemsWrapped);
      homeSecurityHubConnection.off("CallItemsToggled", handleToggleCallItemsWrapped);
      homeSecurityHubConnection.off("DeviceCallHandler", handleDeviceCallHandler);
      homeSecurityHubConnection.off("deviceCallHandler", handleDeviceCallHandler);
      cleanupActiveCall();
    };
  }, []);

  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchingMessages, setIsSearchingMessages] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const [swipingMessageId, setSwipingMessageId] = useState<string | null>(null);
  const [activeScrollDate, setActiveScrollDate] = useState<string>('');
  const [showDateBadge, setShowDateBadge] = useState<boolean>(false);
  const pullStartRef = useRef<number | null>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const longPressTimersRef = useRef<{ [msgId: string]: NodeJS.Timeout }>({});
  const dateBadgeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    const el = listScrollRef.current;
    if (el && el.scrollTop === 0) {
      pullStartRef.current = e.touches[0].clientY;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (pullStartRef.current !== null && listScrollRef.current) {
      const currentY = e.touches[0].clientY;
      const deltaY = currentY - pullStartRef.current;
      if (deltaY > 0) {
        const distance = Math.min(80, deltaY * 0.5);
        setPullDistance(distance);
        if (distance > 5 && e.cancelable) {
          e.preventDefault();
        }
      }
    }
  };

  const handleTouchEnd = async () => {
    if (pullStartRef.current !== null) {
      pullStartRef.current = null;
      if (pullDistance >= 50) {
        setIsRefreshing(true);
        setPullDistance(55);
        try {
          await clearStore(STORES.CHATS);
        } catch (e) {
          console.warn("Could not clear chats cache:", e);
        }
        if (onRefreshPage) {
           onRefreshPage();
        } else {
           await fetchChats();
        }
        setTimeout(() => setIsRefreshing(false), 500);
      }
      setPullDistance(0);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const el = listScrollRef.current;
    if (el && el.scrollTop === 0) {
      pullStartRef.current = e.clientY;
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (pullStartRef.current !== null && listScrollRef.current) {
      const deltaY = e.clientY - pullStartRef.current;
      if (deltaY > 0) {
        const distance = Math.min(80, deltaY * 0.5);
        setPullDistance(distance);
      }
    }
  };

  const handleMouseUp = async () => {
    if (pullStartRef.current !== null) {
      pullStartRef.current = null;
      if (pullDistance >= 50) {
        setIsRefreshing(true);
        setPullDistance(55);
        try {
          await clearStore(STORES.CHATS);
        } catch (e) {
          console.warn("Could not clear chats cache:", e);
        }
        if (onRefreshPage) {
           onRefreshPage();
        } else {
           await fetchChats();
        }
        setTimeout(() => setIsRefreshing(false), 500);
      }
      setPullDistance(0);
    }
  };

  // Fetch all chats on component mount / navigation
  const fetchChats = async (silent = false) => {
    if (!localStorage.getItem('auth_token')) {
      setIsChatsLoading(false);
      return [];
    }
    if (!silent && localChatList.length === 0) {
      setIsChatsLoading(true);
    }
    const timeoutPromise = new Promise<never>((_, reject) => 
      setTimeout(() => reject(new Error("Timeout")), 15000)
    );
    try {
      const data = await Promise.race([getMyChats(), timeoutPromise]);
      if (Array.isArray(data)) {
        const mapped = data.map((chat: any) => {
          let lastMsgText = "No messages yet";
          let lastMsgTime = "Just now";
          if (chat.lastMessage) {
            lastMsgText = getDescriptiveLastMessage(chat.lastMessage);
            lastMsgTime = formatLastMessageTime(chat.lastMessage.sentAt || chat.lastMessage.SentAt);
          }

          return {
            id: chat.id.toString(),
            name: chat.name || (chat.isGroup ? "Group Chat" : "Direct Chat"),
            lastMessage: lastMsgText,
            time: lastMsgTime,
            unread: chat.unreadCount || 0,
            isGroup: !!chat.isGroup,
            description: chat.description || '',
            participants: chat.participants || [],
            imageUrl: chat.imageUrl || chat.ImageUrl || chat.imgUrl || chat.ImgUrl || '',
            partnerImageUrl: (() => {
              if (chat.isGroup) return '';
              const myUid = Number(currentUserIdRef.current || getCurrentPersonId());
              const partner = (chat.participants || []).find((p: any) => Number(p.personId ?? p.PersonId ?? p.id ?? p.Id) !== myUid);
              const partnerId = partner?.personId ?? partner?.PersonId ?? partner?.id ?? partner?.Id;
              const person = (availablePersonsRef.current || []).find((ap: any) => Number(ap.id ?? ap.Id) === Number(partnerId));
              return (
                partner?.profileImageUrl ||
                partner?.ProfileImageUrl ||
                partner?.imageUrl ||
                partner?.ImageUrl ||
                person?.imageUrl ||
                person?.ImageUrl ||
                ''
              );
            })(),
            lastMessageSenderId: chat.lastMessage ? (chat.lastMessage.senderPersonId || chat.lastMessage.SenderPersonId || 0) : 0,
            lastMessageSentAt: parseServerDate(chat.lastMessage?.sentAt || chat.createdAt || chat.CreatedAt).toISOString()
          };
        });
        
        // Immediate set with raw counts
        setLocalChatList(mapped);

        // Background-persist chat profile images into IndexedDB media cache
        prefetchChatAvatars(mapped);

        // Compare recent 30 chats against local IndexedDB cache and only persist changed entries
        const cachedChatsRaw = (await getAllData(STORES.CHATS).catch(() => [])) as any[];
        const cachedChatById = new Map<string, any>();
        for (const cc of cachedChatsRaw || []) {
          if (cc && cc.id !== undefined) cachedChatById.set(String(cc.id), cc);
        }
        const recent30 = mapped.slice(0, 30);
        const changedChats = mapped.filter((chat) => {
          const prev = cachedChatById.get(String(chat.id));
          if (!prev) return true;
          return (
            prev.name !== chat.name ||
            prev.lastMessage !== chat.lastMessage ||
            prev.lastMessageSentAt !== chat.lastMessageSentAt ||
            prev.imageUrl !== chat.imageUrl ||
            prev.partnerImageUrl !== chat.partnerImageUrl ||
            prev.unread !== chat.unread ||
            (prev.participants?.length || 0) !== (chat.participants?.length || 0)
          );
        });
        if (changedChats.length > 0) {
          Promise.all(changedChats.map((chat) => saveData(STORES.CHATS, chat))).catch((err) =>
            console.warn('Cache failed:', err)
          );
        }

        // Asynchronously query live unread counts for all loaded chats with local last-read fallback
        Promise.all(
          mapped.map(async (c: any) => {
            const isCurrentlyOpen =
              isViewActiveRef.current &&
              String(activeChatRef.current?.id || '') === String(c.id) &&
              (typeof document === 'undefined' || document.visibilityState === 'visible');
            if (isCurrentlyOpen) {
              const updated = { ...c, unread: 0 };
              await saveData(STORES.CHATS, updated);
              return updated;
            }

            const serverUnread = Number(c.unread || 0);

            let resolvedUnread = serverUnread;
            const currentUid = Number(currentUserIdRef.current || getCurrentPersonId());
            if (resolvedUnread <= 0 && Number(c.lastMessageSenderId || 0) !== currentUid) {
              const effectiveReadMs = computeEffectiveLastReadTime(
                c.id,
                c.participants,
                currentUid,
                parseServerDate
              );
              const lastMsgMs = c.lastMessageSentAt ? parseServerDate(c.lastMessageSentAt).getTime() : 0;
              if (lastMsgMs > 0 && effectiveReadMs > 0 && lastMsgMs > effectiveReadMs) {
                try {
                  const cached: any = await getData(STORES.MESSAGES, String(c.id));
                  if (cached && Array.isArray(cached.list) && cached.list.length > 0) {
                    const count = cached.list.filter((m: any) => {
                      const sender = Number(m.senderPersonId || m.SenderPersonId || (m.isMe ? currentUid : 0));
                      if (sender === currentUid) return false;
                      const mMs = parseServerDate(m.sentAt || m.SentAt || 0).getTime();
                      return mMs > effectiveReadMs;
                    }).length;
                    resolvedUnread = Math.max(1, count);
                  } else {
                    const prevChat = localChatListRef.current.find((pc) => String(pc.id) === String(c.id));
                    resolvedUnread = Math.max(1, Number(prevChat?.unread || 0));
                  }
                } catch {
                  resolvedUnread = 1;
                }
              }
            }

            const updated = { ...c, unread: Math.max(0, resolvedUnread) };
            const prev = cachedChatById.get(String(c.id));
            if (
              !prev ||
              prev.unread !== updated.unread ||
              prev.lastMessageSentAt !== updated.lastMessageSentAt ||
              prev.lastMessage !== updated.lastMessage
            ) {
              await saveData(STORES.CHATS, updated);
            }
            return updated;
          })
        ).then((updatedList) => {
          setLocalChatList(updatedList);
          // Compare & update history for the most recent 30 chats
          const topIds = new Set(recent30.map((r) => String(r.id)));
          const roomsToCheck = updatedList.filter((r) => topIds.has(String(r.id)));
          preloadChatsHistoryRef.current(roomsToCheck.length > 0 ? roomsToCheck : updatedList.slice(0, 30));
        });

        return mapped;
      }
    } catch (err: any) {
      if (err?.message === "Timeout" || err?.response?.status === 401) {
        console.warn("Real chats load pending/timed out:", err?.message || err);
      } else {
        console.warn("Failed to load real chats", err);
      }
      return localChatList;
    } finally {
      setIsChatsLoading(false);
    }
  };

  // Expose fetchChats ref globally for post-login auto fetch
  useEffect(() => {
    (window as any).__fetchChatsRef = () => fetchChats(true);
    return () => {
      delete (window as any).__fetchChatsRef;
    };
  }, []);

  // Fetch All data from cache or network
  useEffect(() => {
    const loadInitial = async () => {
      try {
        const cachedLogs = await getAllData(STORES.LOGS);
        if (Array.isArray(cachedLogs) && cachedLogs.length > 0) {
          setCallLogs(cachedLogs);
        }
      } catch (err) {
        console.warn("Failed to load initial cached call logs:", err);
      }

      // Fetch fresh call logs exactly once at startup/load
      fetchCallLogs();

      try {
        const cached = await getAllData(STORES.CHATS);
        if (Array.isArray(cached) && cached.length > 0) {
          setLocalChatList(cached as ChatRoom[]);
          (window as any).__cachedChats = cached;
          setIsChatsLoading(false);
          prefetchChatAvatars(cached as any[]);
        }
      } catch (err) {
        console.warn("Failed to load cached chats:", err);
      }

      // Automatically fetch fresh chats from server after load
      fetchChats(true);
    };
    loadInitial();

    // Listen for storage changes from other components or SignalR
    const handleStorageChange = () => {
      const appNames = getStoredAppNamesList();
      if (appNames) {
        const possibleArrays = [
          appNames,
          appNames.personIdNames,
          appNames.PersonIdNames,
          appNames.personNamesId,
          appNames.PersonNamesId,
          appNames.result?.personIdNames,
          appNames.result?.PersonIdNames,
          appNames.result?.personNamesId,
          appNames.result?.PersonNamesId,
          appNames.Result?.personIdNames,
          appNames.Result?.PersonIdNames,
          appNames.Result?.personNamesId,
          appNames.Result?.PersonNamesId,
          appNames.data?.personIdNames,
          appNames.data?.PersonIdNames,
          appNames.data?.personNamesId,
          appNames.data?.PersonNamesId,
          appNames.Data?.personIdNames,
          appNames.Data?.PersonIdNames,
          appNames.Data?.personNamesId,
          appNames.Data?.PersonNamesId,
        ];
        const foundArray = possibleArrays.find(arr => Array.isArray(arr));
        if (foundArray) {
          setAvailablePersons(foundArray);
        }
      }
    };

    // Initial load
    handleStorageChange();

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('app_names_updated', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('app_names_updated', handleStorageChange);
    };
  }, []);

  // Automatically join each chat room once after login; never re-join already-joined chats on list updates
  useEffect(() => {
    const joinAllActiveChats = async () => {
      if (localChatList.length > 0 && String(homeSecurityHubConnection.state) === 'Connected') {
        for (const chat of localChatList) {
          const parsedId = parseInt(chat.id);
          if (!isNaN(parsedId) && !hasJoinedSignalRChat(parsedId)) {
            await joinSignalRChatOnce(parsedId);
          }
        }
      }
    };
    joinAllActiveChats();
  }, [localChatList, homeSecurityHubConnection.state]);

  // Set recording timer
  useEffect(() => {
    if (isRecording && recordingState === 'recording') {
      recordingIntervalRef.current = window.setInterval(() => {
        setRecordingDuration(d => d + 1);
      }, 1000);
    } else {
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    }
    return () => {
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    };
  }, [isRecording, recordingState]);

  const getAttachmentCategory = (att: any): 'audio' | 'video' | 'image' | 'file' => {
    const name = (att?.fileName || att?.FileName || '').toLowerCase();
    const cType = (att?.contentType || att?.ContentType || '').toLowerCase();
    const typeVal = att?.type !== undefined ? att?.type : att?.Type;
    if (cType.includes('audio') || typeVal === MessageType.Audio || typeVal === 'Audio' || typeVal === 2 || (!cType.includes('video') && typeVal !== MessageType.Video && /\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/.test(name))) {
      return 'audio';
    }
    if (cType.includes('video') || typeVal === MessageType.Video || typeVal === 'Video' || typeVal === 3 || /\.(mp4|m4v|webm|mov|avi|mkv)$/.test(name)) {
      return 'video';
    }
    if (cType.includes('image') || typeVal === MessageType.Image || typeVal === 'Image' || typeVal === 1 || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/.test(name)) {
      return 'image';
    }
    return 'file';
  };

  const prefetchChatAvatars = (chats: any[]) => {
    if (!Array.isArray(chats) || chats.length === 0) return;
    const seen = new Set<string>();
    const myUid = Number(currentUserIdRef.current || getCurrentPersonId());
    for (const c of chats.slice(0, 60)) {
      const candidates: string[] = [];
      if (c?.imageUrl) candidates.push(c.imageUrl);
      if (c?.ImageUrl) candidates.push(c.ImageUrl);
      if (c?.partnerImageUrl) candidates.push(c.partnerImageUrl);
      if (!c?.isGroup && Array.isArray(c?.participants)) {
        const partner = c.participants.find(
          (p: any) => Number(p?.personId ?? p?.PersonId ?? p?.id ?? p?.Id) !== myUid
        );
        const pImg =
          partner?.profileImageUrl ||
          partner?.ProfileImageUrl ||
          partner?.imageUrl ||
          partner?.ImageUrl;
        if (pImg) candidates.push(pImg);
      }
      for (const ptr of candidates) {
        if (!ptr || typeof ptr !== 'string' || seen.has(ptr)) continue;
        seen.add(ptr);
        fetchAuthenticatedFile(ptr, {
          priority: FilePriority.LOW,
          scope: 'avatars',
        }).catch(() => {});
      }
    }
  };

  const prefetchChatMedia = (msgs: any[], chatId: string) => {
    if (!Array.isArray(msgs) || msgs.length === 0) return;
    const scope = `chat:${chatId}`;

    // Pass 1 (Highest priority): Audio & Video files within the opened chat (newest first)
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      const atts = m.attachments || m.Attachments || [];
      atts.forEach((att: any) => {
        const pointer = getAttachmentFilePointer(att);
        if (!pointer) return;
        const category = getAttachmentCategory(att);
        if (category === 'audio' || category === 'video') {
          fetchAuthenticatedFile(pointer, {
            priority: FilePriority.CHAT_AUDIO_VIDEO,
            scope,
            fileName: att.fileName || att.FileName,
            contentType: att.contentType || att.ContentType,
          }).catch(() => {});
        }
      });
      if (atts.length === 0 && m.mediaUrl && (m.type === 'audio' || m.type === 'video')) {
        fetchAuthenticatedFile(m.mediaUrl, {
          priority: FilePriority.CHAT_AUDIO_VIDEO,
          scope,
        }).catch(() => {});
      }
    }

    // Pass 2: Images within the opened chat (newest first)
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      const atts = m.attachments || m.Attachments || [];
      atts.forEach((att: any) => {
        const pointer = getAttachmentFilePointer(att);
        if (!pointer) return;
        if (getAttachmentCategory(att) === 'image') {
          fetchAuthenticatedFile(pointer, {
            priority: FilePriority.CHAT_IMAGE,
            scope,
            fileName: att.fileName || att.FileName,
            contentType: att.contentType || att.ContentType,
          }).catch(() => {});
        }
      });
      if (atts.length === 0 && m.mediaUrl && m.type === 'image') {
        fetchAuthenticatedFile(m.mediaUrl, {
          priority: FilePriority.CHAT_IMAGE,
          scope,
        }).catch(() => {});
      }
    }
  };

  const syncedChatIdsRef = useRef<Set<string>>(new Set());
  const isPreloadingChatsRef = useRef(false);

  const mapRawServerMessage = (msg: any) => {
    const parsedDate = parseServerDate(msg.sentAt || msg.SentAt || msg.createdAt || msg.CreatedAt);
    const msgTypeRaw = msg.type !== undefined ? msg.type : msg.Type;
    const msgTypeStr = typeof msgTypeRaw === 'string' ? msgTypeRaw.trim().toLowerCase() : '';
    const msgAtts = msg.attachments || msg.Attachments || [];
    let resolvedType =
      msgTypeRaw === MessageType.Image || msgTypeStr === 'image' || msgTypeStr === '1' ? 'image' :
      msgTypeRaw === MessageType.Video || msgTypeStr === 'video' || msgTypeStr === '2' ? 'video' :
      msgTypeRaw === MessageType.Audio || msgTypeStr === 'audio' || msgTypeStr === '3' ? 'audio' :
      msgTypeRaw === MessageType.File || msgTypeStr === 'file' || msgTypeStr === '4' ? 'file' :
      'text';
    if (resolvedType === 'text' && msgAtts.length > 0) {
      const firstAtt = msgAtts[0];
      const firstType = (firstAtt?.contentType || firstAtt?.ContentType || '').toLowerCase();
      const firstName = (firstAtt?.fileName || firstAtt?.FileName || '').toLowerCase();
      if (firstType.includes('image') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/.test(firstName)) {
        resolvedType = 'image';
      } else if (firstType.includes('video') || /\.(mp4|m4v|webm|mov|avi|mkv)$/.test(firstName)) {
        resolvedType = 'video';
      } else if (firstType.includes('audio') || /\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/.test(firstName)) {
        resolvedType = 'audio';
      } else {
        resolvedType = 'file';
      }
    }
    const rawReplyId =
      msg.replyMessageId ??
      msg.ReplyMessageId ??
      msg.replyToMessageId ??
      msg.ReplyToMessageId ??
      msg.replyTo?.id ??
      msg.ReplyTo?.Id;
    const validReplyId =
      rawReplyId !== undefined && rawReplyId !== null && Number(rawReplyId) > 0
        ? Number(rawReplyId)
        : undefined;

    const resolvedMsgSenderId =
      Number(msg.senderPersonId ?? msg.SenderPersonId ?? msg.senderId ?? msg.SenderId ?? 0) || undefined;
    return {
      id: String(msg.id ?? msg.Id ?? msg.messageId ?? msg.MessageId ?? ''),
      text: msg.content || msg.Content || '',
      time: parsedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      sentAt: parsedDate.toISOString(),
      isMe: resolvedMsgSenderId ? Number(resolvedMsgSenderId) === Number(currentUserId) : msg.senderPersonId === currentUserId,
      senderPersonId: resolvedMsgSenderId,
      senderId: resolvedMsgSenderId,
      senderName: msg.senderName || 'Anonymous',
      type: resolvedType,
      mediaUrl: msgAtts.length > 0 ? getAttachmentFilePointer(msgAtts[0]) : undefined,
      attachments: msgAtts,
      replyMessageId: validReplyId,
      replyToMessageId: validReplyId,
      replyTo: msg.replyTo || msg.ReplyTo
    };
  };

  const getMessageSyncSignature = (m: any): string => {
    const id = String(m?.id ?? '');
    const text = String(m?.text ?? m?.content ?? '');
    const sentAt = String(m?.sentAt ?? '');
    const edited = m?.isEdited || m?.editedAt ? String(m?.editedAt || '1') : '0';
    const del = m?.isDeleted ? '1' : '0';
    const atts = Array.isArray(m?.attachments) ? m.attachments : [];
    const attSig = atts
      .map((a: any) => String(a?.id ?? a?.fileName ?? a?.FileName ?? a?.filePath ?? a?.FilePath ?? ''))
      .join(',');
    const mediaUrl = String(m?.mediaUrl ?? '');
    const replyId = String(m?.replyMessageId ?? m?.replyToMessageId ?? '');
    return `${id}|${text}|${sentAt}|${edited}|${del}|${atts.length}:${attSig}|${mediaUrl}|${replyId}`;
  };

  const sortMessagesChronological = (list: any[]) =>
    [...list].sort((a, b) => parseServerDate(a?.sentAt).getTime() - parseServerDate(b?.sentAt).getTime());

  const messagesTailMatches = (cachedList: any[], serverList: any[], tailCount = 30): boolean => {
    const cleanCached = sortMessagesChronological(
      (cachedList || []).filter((m) => m && !m.isQueuedOutbox && !m.pending && m.status !== 'failed')
    );
    const cleanServer = sortMessagesChronological(serverList || []);
    if (cleanServer.length === 0) return cleanCached.length === 0;
    if (cleanCached.length === 0) return false;

    const serverTail = cleanServer.slice(-tailCount);
    const cachedTail = cleanCached.slice(-serverTail.length);
    if (cachedTail.length !== serverTail.length) return false;

    for (let i = 0; i < serverTail.length; i++) {
      if (getMessageSyncSignature(cachedTail[i]) !== getMessageSyncSignature(serverTail[i])) {
        return false;
      }
    }
    return true;
  };

  const mergeMessagesWithCache = (
    cachedList: any[],
    serverList: any[],
    queuedItems: QueuedOutgoingMessage[]
  ) => {
    const byId = new Map<string, any>();
    for (const m of cachedList || []) {
      if (m && !m.isQueuedOutbox && m.status !== 'failed' && m.id !== undefined) {
        byId.set(String(m.id), m);
      }
    }
    for (const m of serverList || []) {
      if (m && m.id !== undefined) {
        byId.set(String(m.id), m);
      }
    }
    const mergedServer = sortMessagesChronological(Array.from(byId.values()));
    const serverIds = new Set(mergedServer.map((m) => String(m.id)));
    const queuedDisplay = (queuedItems || [])
      .filter((item) => !serverIds.has(String(item.tempId)))
      .map(queuedMessageToDisplay);
    return [...mergedServer, ...queuedDisplay];
  };

  const syncChatHistoryWithTailCheck = async (
    roomId: string,
    cachedList: any[],
    expectedLastSentAt?: string
  ): Promise<{ updated: boolean; list: any[] }> => {
    const parsedId = parseInt(roomId, 10);
    if (isNaN(parsedId) || !localStorage.getItem('auth_token')) {
      return { updated: false, list: cachedList };
    }

    const cleanCached = sortMessagesChronological(
      (cachedList || []).filter((m) => m && !m.isQueuedOutbox && !m.pending && m.status !== 'failed')
    );
    const hasCache = cleanCached.length > 0;
    const queuedForRoom = await getQueuedMessagesForChat(roomId);

    // If cache exists and already synced in this session with no newer lastMessage timestamp, skip API call
    if (hasCache && syncedChatIdsRef.current.has(roomId)) {
      const lastCachedTime = parseServerDate(cleanCached[cleanCached.length - 1]?.sentAt).getTime();
      const expectedTime = expectedLastSentAt ? parseServerDate(expectedLastSentAt).getTime() : 0;
      if (!expectedTime || lastCachedTime >= expectedTime) {
        return { updated: false, list: mergeMessagesWithCache(cleanCached, [], queuedForRoom) };
      }
    }

    // Check last 30 messages first when cache already exists to detect any changes without full re-fetch
    if (hasCache) {
      const tailRaw = await getChatMessages(parsedId, 1, 30);
      if (Array.isArray(tailRaw)) {
        const tailMapped = tailRaw.map(mapRawServerMessage);
        if (messagesTailMatches(cleanCached, tailMapped, 30)) {
          syncedChatIdsRef.current.add(roomId);
          return { updated: false, list: mergeMessagesWithCache(cleanCached, [], queuedForRoom) };
        }

        // Last 30 messages differ — merge changes directly if all changes are within those 30,
        // otherwise pull pages until saved cache overlaps with server history
        const cachedIdSet = new Set(cleanCached.map((m) => String(m.id)));
        const tailOverlapsCache =
          tailMapped.length < 30 || tailMapped.some((m) => cachedIdSet.has(String(m.id)));

        if (tailOverlapsCache) {
          const merged = mergeMessagesWithCache(cleanCached, tailMapped, queuedForRoom);
          await saveData(STORES.MESSAGES, { chatId: roomId, list: merged });
          syncedChatIdsRef.current.add(roomId);
          return { updated: true, list: merged };
        }

        let collectedServer: any[] = [];
        for (let page = 1; page <= 3; page++) {
          const batchRaw = await getChatMessages(parsedId, page, 100);
          if (!Array.isArray(batchRaw) || batchRaw.length === 0) break;
          const batchMapped = batchRaw.map(mapRawServerMessage);
          collectedServer = [...collectedServer, ...batchMapped];
          const overlaps = batchMapped.some((m) => cachedIdSet.has(String(m.id)));
          if (overlaps || batchMapped.length < 100) break;
        }
        const merged = mergeMessagesWithCache(cleanCached, collectedServer, queuedForRoom);
        await saveData(STORES.MESSAGES, { chatId: roomId, list: merged });
        syncedChatIdsRef.current.add(roomId);
        return { updated: true, list: merged };
      }
    }

    // No cache yet — fetch initial history and save locally
    const initialRaw = await getChatMessages(parsedId, 1, 100);
    if (Array.isArray(initialRaw)) {
      const mapped = initialRaw.map(mapRawServerMessage);
      const merged = mergeMessagesWithCache([], mapped, queuedForRoom);
      await saveData(STORES.MESSAGES, { chatId: roomId, list: merged });
      syncedChatIdsRef.current.add(roomId);
      return { updated: true, list: merged };
    }

    return { updated: false, list: queuedForRoom.map(queuedMessageToDisplay) };
  };

  const syncChatListPreviewFromMessages = (roomId: string, list: any[]) => {
    if (!Array.isArray(list) || list.length === 0) return;
    const latest = list[list.length - 1];
    if (!latest) return;
    const descriptive = getDescriptiveLastMessage(latest);
    if (!descriptive || descriptive === 'No messages yet') return;
    const latestSentAt = latest.sentAt || latest.SentAt;
    const latestSenderId = latest.senderPersonId || latest.SenderPersonId || (latest.isMe ? currentUserIdRef.current : 0);

    setLocalChatList((prevList) => {
      let changed = false;
      const nextList = prevList.map((c) => {
        if (String(c.id) !== String(roomId)) return c;
        if (c.lastMessage === descriptive && (!latestSentAt || c.lastMessageSentAt === latestSentAt)) {
          return c;
        }
        changed = true;
        const updated = {
          ...c,
          lastMessage: descriptive,
          time: latestSentAt ? formatLastMessageTime(latestSentAt, c.time) : c.time,
          lastMessageSentAt: latestSentAt || c.lastMessageSentAt,
          lastMessageSenderId: latestSenderId || c.lastMessageSenderId,
        };
        saveData(STORES.CHATS, updated).catch(() => {});
        return updated;
      });
      return changed ? nextList : prevList;
    });
  };

  // Preload chat histories in the background without blocking the active chat
  const preloadChatsHistoryRef = useRef<(rooms: any[]) => Promise<void>>(async () => {});
  preloadChatsHistoryRef.current = async (rooms: any[]) => {
    if (isPreloadingChatsRef.current) return;
    if (!Array.isArray(rooms) || rooms.length === 0) return;
    if (!localStorage.getItem('auth_token')) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    isPreloadingChatsRef.current = true;
    try {
      for (const room of rooms) {
        if (!localStorage.getItem('auth_token')) break;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
        const roomId = String(room?.id ?? '');
        if (!roomId) continue;
        // Active chat syncs via loadActiveChatMessages
        if (String(activeChatRef.current?.id || '') === roomId) continue;
        try {
          const cachedRecord: any = await getData(STORES.MESSAGES, roomId);
          const cachedList = Array.isArray(cachedRecord?.list) ? cachedRecord.list : [];
          const synced = await syncChatHistoryWithTailCheck(roomId, cachedList, room.lastMessageSentAt);
          if (synced.list.length > 0) {
            syncChatListPreviewFromMessages(roomId, synced.list);
          }
        } catch {
          // quietly skip failed room preload; will retry on open
        }
      }
    } finally {
      isPreloadingChatsRef.current = false;
    }
  };

  // Default scroll to bottom whenever a chat is opened
  useEffect(() => {
    const id = activeChat?.id ? String(activeChat.id) : null;
    if (id && lastOpenedChatIdRef.current !== id) {
      lastOpenedChatIdRef.current = id;
      shouldSnapToBottomRef.current = true;
      setShowScrollButton(false);
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    } else if (!id) {
      lastOpenedChatIdRef.current = null;
      shouldSnapToBottomRef.current = false;
      setShowScrollButton(false);
    }
  }, [activeChat?.id]);

  useEffect(() => {
    if (!activeChat?.id || !shouldSnapToBottomRef.current) return;
    const snap = () => {
      const el = scrollRef.current;
      if (!el || !shouldSnapToBottomRef.current) return;
      el.scrollTop = el.scrollHeight;
    };
    snap();
    const rafId = window.requestAnimationFrame(snap);
    const t1 = window.setTimeout(snap, 60);
    const t2 = window.setTimeout(snap, 180);
    const t3 = window.setTimeout(snap, 420);
    const t4 = window.setTimeout(snap, 850);
    const t5 = window.setTimeout(() => {
      snap();
      if (!isMessagesLoading) {
        shouldSnapToBottomRef.current = false;
      }
    }, 1400);

    // Keep pinned to bottom as images/previews/layout finish settling right after opening
    let resizeObserver: ResizeObserver | null = null;
    const container = scrollRef.current;
    const contentEl = container?.firstElementChild as HTMLElement | null;
    if (contentEl && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (shouldSnapToBottomRef.current) {
          snap();
        }
      });
      resizeObserver.observe(contentEl);
    }

    const cancelSnap = () => {
      shouldSnapToBottomRef.current = false;
    };
    container?.addEventListener('wheel', cancelSnap, { passive: true });
    container?.addEventListener('touchmove', cancelSnap, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.clearTimeout(t5);
      resizeObserver?.disconnect();
      container?.removeEventListener('wheel', cancelSnap);
      container?.removeEventListener('touchmove', cancelSnap);
    };
  }, [activeChat?.id, messages.length, callLogs.length, isMessagesLoading]);

  // Handle active chat messages hook
  const loadActiveChatMessages = async (roomId: string) => {
    setActiveMediaScope(`chat:${roomId}`);
    shouldSnapToBottomRef.current = true;
    let cachedList: any[] = [];
    let hasCache = false;
    
    // Attempt to load immediately from IndexedDB cache first
    try {
      const cached = await getData(STORES.MESSAGES, roomId);
      if (cached && Array.isArray((cached as any).list) && (cached as any).list.length > 0) {
        cachedList = (cached as any).list;
        const queuedForRoom = await getQueuedMessagesForChat(roomId);
        const existingIds = new Set(cachedList.map((m: any) => String(m.id)));
        const initialMerged = [
          ...cachedList,
          ...queuedForRoom.filter((item) => !existingIds.has(String(item.tempId))).map(queuedMessageToDisplay),
        ];
        setMessages(initialMerged);
        prefetchChatMedia(cachedList, roomId);
        hasCache = true;
        setTimeout(() => {
          if (shouldSnapToBottomRef.current && scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
          }
        }, 50);
      }
    } catch (err) {
      console.warn("Cache load failed:", err);
    }

    if (!hasCache) {
      setIsMessagesLoading(true);
    }

    try {
      const chatSummary = localChatListRef.current.find((c) => String(c.id) === String(roomId));
      const result = await syncChatHistoryWithTailCheck(roomId, cachedList, chatSummary?.lastMessageSentAt);
      if (result.list.length > 0) {
        syncChatListPreviewFromMessages(roomId, result.list);
      }
      if (result.updated || !hasCache) {
        setMessages(result.list);
        prefetchChatMedia(result.list, roomId);
        setTimeout(() => {
          if (shouldSnapToBottomRef.current && scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
          }
        }, 100);
      }
    } catch (err) {
      console.warn("Failed to sync messages from chat API, keeping cached history:", err);
    } finally {
      setIsMessagesLoading(false);
    }
  };

  // Auto-save active chat messages to IndexedDB whenever messages change
  useEffect(() => {
    const roomId = activeChat?.id;
    if (!roomId || messages.length === 0) return;
    const timer = window.setTimeout(() => {
      saveData(STORES.MESSAGES, { chatId: roomId, list: messages }).catch(() => {});
    }, 250);
    return () => window.clearTimeout(timer);
  }, [activeChat?.id, messages]);

  useEffect(() => {
    setActiveMediaScope(activeChat?.id ? `chat:${activeChat.id}` : null);
    if (activeChat?.id) {
      loadActiveChatMessages(activeChat.id);
      if (isViewActive) {
        markChatRead(activeChat.id);
      }
    }
  }, [activeChat?.id, currentUserId, isViewActive]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && isViewActiveRef.current && activeChatRef.current?.id) {
        markChatRead(activeChatRef.current.id);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Handle notification to parent wrapper to disable layout frame tabs
  useEffect(() => {
    if (isViewActive) {
      onChatActive(!!activeChat || showDirectMessage);
      return () => onChatActive(false);
    }
  }, [activeChat, showDirectMessage, onChatActive, isViewActive]);

  // Update activeChatId in localStorage for notifications
  useEffect(() => {
    if (activeChat) {
      localStorage.setItem('activeChatId', activeChat.id);
    } else {
      localStorage.removeItem('activeChatId');
    }
  }, [activeChat]);

  // Send message implementation (Text)
  const handleSendMessage = async () => {
    if (!messageText.trim() || !activeChat) return;
    triggerHaptic('send');
    const txt = messageText;
    const currentReplyTo = replyTo;
    const parsedReplyId = currentReplyTo ? parseInt(currentReplyTo.id, 10) : undefined;
    const validReplyId = parsedReplyId && !isNaN(parsedReplyId) && parsedReplyId > 0 ? parsedReplyId : undefined;
    
    // Optimistic update
    const tempId = Date.now().toString();
    const serverNow = getServerTime();
    const localMessage = {
      id: tempId,
      text: txt,
      time: serverNow.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      sentAt: serverNow.toISOString(),
      isMe: true,
      senderPersonId: currentUserId || undefined,
      senderId: currentUserId || undefined,
      senderName: 'You',
      type: 'text',
      attachments: [],
      replyMessageId: validReplyId,
      replyToMessageId: validReplyId,
      replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
      pending: true
    };
    
    setMessages(prev => [...prev, localMessage]);
    setMessageText('');
    setReplyTo(null);
    setTimeout(() => scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight), 100);

    try {
      const payload = {
        chatId: parseInt(activeChat.id),
        content: txt,
        type: MessageType.Text,
        attachments: [],
        replyToMessageId: validReplyId
      };
      
      const res = await sendMessage(payload);
      const extracted = extractServerMessageData(res);
      
      if (extracted) {
        triggerHaptic('success');
        playNotificationSound('messageSent');
        const resolvedReplyId = extracted.replyMessageId ?? extracted.replyToMessageId ?? validReplyId;
        
        // Reconcile localMessage unless SignalR already delivered authoritative server state
        setMessages(prev => {
          const alreadyFromSignalR =
            extracted.id &&
            (signalRMsgIdsRef.current.has(extracted.id) ||
              prev.some(m => String(m.id) === String(extracted.id) && !m.pending));
          if (alreadyFromSignalR) {
            const next = prev.filter(m => m.id !== tempId);
            saveData(STORES.MESSAGES, { chatId: activeChat.id, list: next }).catch(() => {});
            return next;
          }
          const next = prev.map(m => m.id === tempId ? {
            ...m,
            id: extracted.id || tempId,
            text: extracted.content || txt,
            time: extracted.time,
            sentAt: extracted.sentAt,
            replyMessageId: resolvedReplyId,
            replyToMessageId: resolvedReplyId,
            replyTo: extracted.replyTo || currentReplyTo,
            pending: false,
            sentViaApi: true
          } : m);
          saveData(STORES.MESSAGES, { chatId: activeChat.id, list: next }).catch(() => {});
          return next;
        });

        if (activeChat && !(extracted.id && signalRMsgIdsRef.current.has(extracted.id))) {
          setLocalChatList(prevList => {
            let updatedItem: any = null;
            const nextList = prevList.map(c => {
              if (c.id === activeChat.id) {
                updatedItem = {
                  ...c,
                  lastMessage: getDescriptiveLastMessage(extracted.raw) || txt,
                  time: formatLastMessageTime(extracted.sentAt),
                  lastMessageSenderId: currentUserId || 0,
                  lastMessageSentAt: extracted.sentAt
                };
                saveData(STORES.CHATS, updatedItem).catch(() => {});
                return updatedItem;
              }
              return c;
            });
            if (updatedItem) {
              return [updatedItem, ...nextList.filter(c => c.id !== activeChat.id)];
            }
            return nextList;
          });
        }
      } else {
        triggerHaptic('error');
        const failedItem: QueuedOutgoingMessage = {
          tempId,
          chatId: String(activeChat.id),
          content: txt,
          type: MessageType.Text,
          uiType: 'text',
          attachments: [],
          replyToMessageId: validReplyId,
          replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
          sentAt: serverNow.toISOString(),
          time: localMessage.time,
          createdAt: Date.now(),
        };
        await enqueueFailedMessage(failedItem);
        setMessages(prev => {
          const next = prev.map(m => m.id === tempId ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m);
          saveData(STORES.MESSAGES, { chatId: activeChat.id, list: next }).catch(() => {});
          return next;
        });
      }
    } catch (err: any) {
      triggerHaptic('error');
      console.error("Failed to send message via API, queued for retry when online:", err);
      const failedItem: QueuedOutgoingMessage = {
        tempId,
        chatId: String(activeChat.id),
        content: txt,
        type: MessageType.Text,
        uiType: 'text',
        attachments: [],
        replyToMessageId: validReplyId,
        replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
        sentAt: serverNow.toISOString(),
        time: localMessage.time,
        createdAt: Date.now(),
      };
      await enqueueFailedMessage(failedItem);
      setMessages(prev => {
        const next = prev.map(m => m.id === tempId ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m);
        saveData(STORES.MESSAGES, { chatId: activeChat.id, list: next }).catch(() => {});
        return next;
      });
    }
  };

  const deletePreviewItem = (e: React.MouseEvent, idxToDelete: number) => {
    e.stopPropagation();
    const updated = mediaPreviews.filter((_, idx) => idx !== idxToDelete);
    if (updated.length === 0) {
      handleCancelAttachment();
    } else {
      setMediaPreviews(updated);
      let nextActive = mediaActiveIndex;
      if (mediaActiveIndex >= updated.length) {
        nextActive = updated.length - 1;
      }
      setMediaActiveIndex(nextActive);
      const activeItem = updated[nextActive];
      if (activeItem) {
        setAttachmentFileName(activeItem.fileName);
        setAttachmentContentType(activeItem.contentType);
        setAttachmentFileSize(activeItem.fileSize);
        setAttachmentPathBase64(activeItem.pathBase64);
        setAttachmentType(activeItem.type);
      }
    }
  };

  // Convert File object to Base64 String and Auto-Populate Form Fields
  const handleAttachmentUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const inputFiles = e.target.files;
    if (!inputFiles || inputFiles.length === 0) return;

    const filesList = Array.from(inputFiles);
    // Reset input value immediately so re-selecting the same file works after cancel
    e.target.value = '';

    // Abort any previously queued FileReader reads before starting a new selection
    activeFileReadersRef.current.forEach((reader) => {
      try {
        if (reader.readyState === FileReader.LOADING) reader.abort();
      } catch {}
    });
    activeFileReadersRef.current = [];

    const opId = ++attachmentOpIdRef.current;
    setMediaPreviews([]);
    setMediaActiveIndex(0);
    setAttachmentCaption('');
    setIsPreparingAttachments(true);
    setShowAttachmentModal(true);

    const promises = filesList.map((file: any) => {
      return new Promise<MediaPreviewItem | null>((resolve) => {
        const reader = new FileReader();
        activeFileReadersRef.current.push(reader);

        let determinedType = MessageType.File;
        if (file.type.startsWith('image/')) {
          determinedType = MessageType.Image;
        } else if (file.type.startsWith('video/')) {
          determinedType = MessageType.Video;
        } else if (file.type.startsWith('audio/')) {
          determinedType = MessageType.Audio;
        }

        reader.onloadend = () => {
          if (attachmentOpIdRef.current !== opId || !reader.result) {
            resolve(null);
            return;
          }
          resolve({
            fileName: file.name,
            contentType: file.type || 'application/octet-stream',
            fileSize: file.size,
            pathBase64: reader.result as string,
            type: determinedType,
          });
        };
        reader.onabort = () => resolve(null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
    });

    Promise.all(promises).then((rawResults) => {
      if (attachmentOpIdRef.current !== opId) return;
      activeFileReadersRef.current = [];
      const results = rawResults.filter((item): item is MediaPreviewItem => item !== null);
      setIsPreparingAttachments(false);

      if (results.length === 0) {
        setShowAttachmentModal(false);
        return;
      }

      setMediaPreviews(results);
      setMediaActiveIndex(0);
      setAttachmentFileName(results[0].fileName);
      setAttachmentContentType(results[0].contentType);
      setAttachmentFileSize(results[0].fileSize);
      setAttachmentPathBase64(results[0].pathBase64);
      setAttachmentThumbnailPath('');
      setAttachmentType(results[0].type);
    });
  };

  // Cancel all file selection, reading, previewing, and upload operations
  const handleCancelAttachment = () => {
    triggerHaptic('light');
    attachmentOpIdRef.current += 1;

    // 1. Abort all in-progress FileReader operations
    activeFileReadersRef.current.forEach((reader) => {
      try {
        if (reader.readyState === FileReader.LOADING) {
          reader.abort();
        }
      } catch {}
    });
    activeFileReadersRef.current = [];

    // 2. Abort any in-flight attachment network upload and remove its pending optimistic bubble
    if (attachmentAbortRef.current) {
      attachmentAbortRef.current.abort();
      attachmentAbortRef.current = null;
    }
    if (pendingAttachmentTempIdsRef.current.size > 0) {
      const idsToRemove = new Set(pendingAttachmentTempIdsRef.current);
      pendingAttachmentTempIdsRef.current.clear();
      setMessages((prev) => prev.filter((m) => !idsToRemove.has(String(m.id))));
    }

    // 3. Reset file inputs so selecting the same files again works cleanly
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (mediaInputRef.current) mediaInputRef.current.value = '';
    if (audioInputRef.current) audioInputRef.current.value = '';

    // 4. Reset modal & attachment state
    sendingAttachmentLockRef.current = false;
    setIsPreparingAttachments(false);
    setIsSendingAttachment(false);
    setIsSendingMessage(false);
    setShowAttachmentModal(false);
    setMediaPreviews([]);
    setMediaActiveIndex(0);
    setAttachmentFileName('');
    setAttachmentContentType('');
    setAttachmentFileSize(0);
    setAttachmentPathBase64('');
    setAttachmentThumbnailPath('');
    setAttachmentCaption('');
  };

  // Submit and send custom filled attachment
  const handleSendAttachment = async () => {
    if (!activeChat || isPreparingAttachments || sendingAttachmentLockRef.current) return;
    sendingAttachmentLockRef.current = true;

    // Construct attachments array from mediaPreviews
    const attachmentsToSend = mediaPreviews.map(p => ({
      fileName: p.fileName,
      filePath: p.pathBase64,
      contentType: p.contentType,
      fileSize: p.fileSize,
      thumbnailPath: "",
      type: p.type
    }));

    // If no mediaPreviews (fallback safety)
    if (attachmentsToSend.length === 0 && attachmentPathBase64) {
      attachmentsToSend.push({
        fileName: attachmentFileName,
        filePath: attachmentPathBase64,
        contentType: attachmentContentType,
        fileSize: attachmentFileSize,
        thumbnailPath: attachmentThumbnailPath,
        type: attachmentType
      });
    }

    if (attachmentsToSend.length === 0) {
      sendingAttachmentLockRef.current = false;
      handleCancelAttachment();
      return;
    }

    const currentReplyTo = replyTo;
    const parsedReplyId = currentReplyTo ? parseInt(currentReplyTo.id, 10) : undefined;
    const validReplyId = parsedReplyId && !isNaN(parsedReplyId) && parsedReplyId > 0 ? parsedReplyId : undefined;

    const body = {
      chatId: parseInt(activeChat.id),
      content: attachmentCaption || "",
      type: attachmentsToSend.length === 1 ? attachmentsToSend[0].type : MessageType.File,
      attachments: attachmentsToSend,
      replyToMessageId: validReplyId
    };

    const tempId = "attach-temp-" + Date.now().toString();
    pendingAttachmentTempIdsRef.current.add(tempId);

    const abortController = new AbortController();
    attachmentAbortRef.current = abortController;

    const serverNow = getServerTime();
    // Create a local optimistic message displaying base64 previews
    const optimisticMessage = {
      id: tempId,
      text: attachmentCaption || "",
      time: serverNow.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      sentAt: serverNow.toISOString(),
      isMe: true,
      senderPersonId: currentUserId || undefined,
      senderId: currentUserId || undefined,
      senderName: 'You',
      type: body.type === MessageType.Image ? 'image' : body.type === MessageType.Audio ? 'audio' : body.type === MessageType.Video ? 'video' : body.type === MessageType.File ? 'file' : 'text',
      attachments: attachmentsToSend.map((att, idx) => ({
        id: idx.toString(),
        fileName: att.fileName,
        filePath: att.filePath, // Base64 content for local preview
        contentType: att.contentType,
        fileSize: att.fileSize,
        type: att.type
      })),
      replyMessageId: validReplyId,
      replyToMessageId: validReplyId,
      replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
      pending: true
    };

    // Update UI list immediately with optimistic message
    setMessages(prev => [...prev, optimisticMessage]);
    setTimeout(() => scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight), 100);

    // Reset modals and form inputs immediately so user doesn't wait on upload
    setShowAttachmentModal(false);
    setMediaPreviews([]);
    setMediaActiveIndex(0);
    setAttachmentFileName('');
    setAttachmentContentType('');
    setAttachmentFileSize(0);
    setAttachmentPathBase64('');
    setAttachmentThumbnailPath('');
    setAttachmentCaption('');
    setReplyTo(null);

    setIsSendingAttachment(true);
    setIsSendingMessage(true);
    triggerHaptic('send');

    try {
      const res = await sendMessage(body, { signal: abortController.signal });
      pendingAttachmentTempIdsRef.current.delete(tempId);
      console.log('SendAttachment Dto Success:', res);
      const extracted = extractServerMessageData(res);
      if (extracted) {
        triggerHaptic('success');
        const resolvedReplyId = extracted.replyMessageId ?? extracted.replyToMessageId ?? validReplyId;
        setMessages(prev => {
          const alreadyFromSignalR =
            extracted.id &&
            (signalRMsgIdsRef.current.has(extracted.id) ||
              prev.some(m => String(m.id) === String(extracted.id) && !m.pending));
          if (alreadyFromSignalR) {
            const next = prev.filter(m => m.id !== tempId);
            saveData(STORES.MESSAGES, { chatId: activeChat!.id, list: next }).catch(() => {});
            return next;
          }
          // Replace tempId with server response until SignalR delivers authoritative update
          const next = prev.map(m => m.id === tempId ? {
            ...m,
            id: extracted.id || tempId,
            text: extracted.content || m.text,
            time: extracted.time,
            sentAt: extracted.sentAt,
            replyMessageId: resolvedReplyId,
            replyToMessageId: resolvedReplyId,
            replyTo: extracted.replyTo || currentReplyTo,
            pending: false,
            sentViaApi: true,
            mediaUrl: extracted.attachments && extracted.attachments.length > 0 ? getAttachmentFilePointer(extracted.attachments[0]) : undefined,
            attachments: extracted.attachments || []
          } : m);
          saveData(STORES.MESSAGES, { chatId: activeChat!.id, list: next }).catch(() => {});
          return next;
        });
        if (extracted.attachments && extracted.attachments.length > 0) {
          prefetchChatMedia([{ attachments: extracted.attachments }], activeChat!.id);
        }

        if (activeChat && !(extracted.id && signalRMsgIdsRef.current.has(extracted.id))) {
          setLocalChatList(prevList => {
            let updatedItem: any = null;
            const nextList = prevList.map(c => {
              if (c.id === activeChat.id) {
                updatedItem = {
                  ...c,
                  lastMessage: getDescriptiveLastMessage({
                    ...(extracted.raw || {}),
                    content: extracted.content ?? attachmentCaption,
                    type: extracted.type ?? body.type,
                    attachments: (extracted.attachments && extracted.attachments.length > 0)
                      ? extracted.attachments
                      : attachmentsToSend,
                  }) || attachmentCaption,
                  time: formatLastMessageTime(extracted.sentAt),
                  lastMessageSenderId: currentUserId || 0,
                  lastMessageSentAt: extracted.sentAt
                };
                saveData(STORES.CHATS, updatedItem).catch(() => {});
                return updatedItem;
              }
              return c;
            });
            if (updatedItem) {
              return [updatedItem, ...nextList.filter(c => c.id !== activeChat.id)];
            }
            return nextList;
          });
        }
      } else {
        triggerHaptic('error');
        const failedItem: QueuedOutgoingMessage = {
          tempId,
          chatId: String(activeChat!.id),
          content: optimisticMessage.text,
          type: body.type,
          uiType: optimisticMessage.type as QueuedOutgoingMessage['uiType'],
          attachments: attachmentsToSend,
          replyToMessageId: validReplyId,
          replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
          sentAt: serverNow.toISOString(),
          time: optimisticMessage.time,
          createdAt: Date.now(),
        };
        await enqueueFailedMessage(failedItem);
        setMessages(prev => {
          const next = prev.map(m => m.id === tempId ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m);
          saveData(STORES.MESSAGES, { chatId: activeChat!.id, list: next }).catch(() => {});
          return next;
        });
      }
    } catch (err: any) {
      pendingAttachmentTempIdsRef.current.delete(tempId);
      if (abortController.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        setMessages(prev => prev.filter(m => m.id !== tempId));
        return;
      }
      triggerHaptic('error');
      console.error("API error sending attachment, keeping optimistic with failed state and queueing retry:", err);
      const failedItem: QueuedOutgoingMessage = {
        tempId,
        chatId: String(activeChat!.id),
        content: optimisticMessage.text,
        type: body.type,
        uiType: optimisticMessage.type as QueuedOutgoingMessage['uiType'],
        attachments: attachmentsToSend,
        replyToMessageId: validReplyId,
        replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
        sentAt: serverNow.toISOString(),
        time: optimisticMessage.time,
        createdAt: Date.now(),
      };
      await enqueueFailedMessage(failedItem);
      setMessages(prev => {
        const next = prev.map(m => m.id === tempId ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m);
        saveData(STORES.MESSAGES, { chatId: activeChat!.id, list: next }).catch(() => {});
        return next;
      });
    } finally {
      sendingAttachmentLockRef.current = false;
      if (attachmentAbortRef.current === abortController) {
        attachmentAbortRef.current = null;
      }
      setIsSendingAttachment(false);
      setIsSendingMessage(false);
    }
  };

  // Recording audio voice message
  const handleSendVoiceMessage = async (durationSecs: number, audioBlob?: Blob, base64Audio?: string) => {
    if (!activeChat) return;
    
    // Improved mock string that is valid base64 with audio/mpeg (MP3) prefix
    const audioPath = base64Audio || ("data:audio/mpeg;base64,GkXfo69Chu1" + "A".repeat(Math.max(0, 100 - durationSecs)) + "==");
      
    const tempId = "voice-temp-" + Date.now().toString();
    const currentReplyTo = replyTo;
    const parsedReplyId = currentReplyTo ? parseInt(currentReplyTo.id, 10) : undefined;
    const validReplyId = parsedReplyId && !isNaN(parsedReplyId) && parsedReplyId > 0 ? parsedReplyId : undefined;

    const voiceNow = getServerTime();
    // Create a local optimistic voice message
    const optimisticMessage = {
      id: tempId,
      text: '',
      time: voiceNow.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      sentAt: voiceNow.toISOString(),
      isMe: true,
      senderPersonId: currentUserId || undefined,
      senderId: currentUserId || undefined,
      senderName: 'You',
      type: 'audio',
      duration: durationSecs,
      mediaUrl: base64Audio || audioPath,
      attachments: [
        {
          id: "0",
          fileName: 'audio_voice_note.mp3',
          filePath: base64Audio || audioPath,
          contentType: 'audio/mpeg',
          fileSize: audioBlob ? audioBlob.size : durationSecs * 1024,
          type: MessageType.Audio
        }
      ],
      replyMessageId: validReplyId,
      replyToMessageId: validReplyId,
      replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
      pending: true
    };

    setMessages(prev => [...prev, optimisticMessage]);
    setReplyTo(null);
    triggerHaptic('send');
    setTimeout(() => scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight), 100);

    try {
      const body = {
        chatId: parseInt(activeChat.id),
        content: '',
        type: MessageType.Audio,
        attachments: [
          {
            fileName: 'audio_voice_note.mp3',
            filePath: audioBlob || base64Audio || audioPath,
            contentType: 'audio/mpeg',
            fileSize: audioBlob ? audioBlob.size : durationSecs * 1024,
            thumbnailPath: '',
            type: MessageType.Audio
          }
        ],
        replyToMessageId: validReplyId
      };
      
      const res = await sendMessage(body);
      console.log('Send Voice Message Success', res);
      const extracted = extractServerMessageData(res);
      if (extracted) {
        triggerHaptic('success');
        const resolvedReplyId = extracted.replyMessageId ?? extracted.replyToMessageId ?? validReplyId;
        setMessages(prev => {
          const alreadyFromSignalR =
            extracted.id &&
            (signalRMsgIdsRef.current.has(extracted.id) ||
              prev.some(m => String(m.id) === String(extracted.id) && !m.pending));
          if (alreadyFromSignalR) {
            const next = prev.filter(m => m.id !== tempId);
            saveData(STORES.MESSAGES, { chatId: activeChat!.id, list: next }).catch(() => {});
            return next;
          }
          const next = prev.map(m => m.id === tempId ? {
            ...m,
            id: extracted.id || tempId,
            time: extracted.time,
            sentAt: extracted.sentAt,
            replyMessageId: resolvedReplyId,
            replyToMessageId: resolvedReplyId,
            replyTo: extracted.replyTo || currentReplyTo,
            pending: false,
            sentViaApi: true,
            mediaUrl: extracted.attachments && extracted.attachments.length > 0 ? getAttachmentFilePointer(extracted.attachments[0]) : m.mediaUrl,
            attachments: extracted.attachments || []
          } : m);
          saveData(STORES.MESSAGES, { chatId: activeChat!.id, list: next }).catch(() => {});
          return next;
        });
        if (extracted.attachments && extracted.attachments.length > 0) {
          prefetchChatMedia([{ attachments: extracted.attachments }], activeChat!.id);
        }

        if (activeChat && !(extracted.id && signalRMsgIdsRef.current.has(extracted.id))) {
          setLocalChatList(prevList => {
            let updatedItem: any = null;
            const nextList = prevList.map(c => {
              if (c.id === activeChat.id) {
                updatedItem = {
                  ...c,
                  lastMessage: getDescriptiveLastMessage(extracted.raw) || '🎙️ Voice note',
                  time: formatLastMessageTime(extracted.sentAt),
                  lastMessageSenderId: currentUserId || 0,
                  lastMessageSentAt: extracted.sentAt
                };
                saveData(STORES.CHATS, updatedItem).catch(() => {});
                return updatedItem;
              }
              return c;
            });
            if (updatedItem) {
              return [updatedItem, ...nextList.filter(c => c.id !== activeChat.id)];
            }
            return nextList;
          });
        }
      } else {
        triggerHaptic('error');
        const failedItem: QueuedOutgoingMessage = {
          tempId,
          chatId: String(activeChat.id),
          content: '',
          type: MessageType.Audio,
          uiType: 'audio',
          attachments: [
            {
              fileName: 'audio_voice_note.mp3',
              filePath: audioBlob || base64Audio || audioPath,
              contentType: 'audio/mpeg',
              fileSize: audioBlob ? audioBlob.size : durationSecs * 1024,
              thumbnailPath: '',
              type: MessageType.Audio
            }
          ],
          replyToMessageId: validReplyId,
          replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
          sentAt: optimisticMessage.sentAt,
          time: optimisticMessage.time,
          createdAt: Date.now(),
        };
        await enqueueFailedMessage(failedItem);
        setMessages(prev => {
          const next = prev.map(m => m.id === tempId ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m);
          saveData(STORES.MESSAGES, { chatId: activeChat.id, list: next }).catch(() => {});
          return next;
        });
      }
    } catch (err) {
      triggerHaptic('error');
      console.error("API voice note err, queueing retry when online:", err);
      const failedItem: QueuedOutgoingMessage = {
        tempId,
        chatId: String(activeChat.id),
        content: '',
        type: MessageType.Audio,
        uiType: 'audio',
        attachments: [
          {
            fileName: 'audio_voice_note.mp3',
            filePath: audioBlob || base64Audio || audioPath,
            contentType: 'audio/mpeg',
            fileSize: audioBlob ? audioBlob.size : durationSecs * 1024,
            thumbnailPath: '',
            type: MessageType.Audio
          }
        ],
        replyToMessageId: validReplyId,
        replyTo: currentReplyTo ? { ...currentReplyTo } : undefined,
        sentAt: optimisticMessage.sentAt,
        time: optimisticMessage.time,
        createdAt: Date.now(),
      };
      await enqueueFailedMessage(failedItem);
      setMessages(prev => {
        const next = prev.map(m => m.id === tempId ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m);
        saveData(STORES.MESSAGES, { chatId: activeChat.id, list: next }).catch(() => {});
        return next;
      });
    }
  };

  const startRecordingAudio = async () => {
    triggerHaptic('medium');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Recording not supported in this browser");
      }
      playNotificationSound('recording');

      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
        mediaRecorderRef.current.resume();
        setIsRecording(true);
        setRecordingState('recording');
        handleLocalUserTyping('recording voice message');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setRecordingStream(stream);
      audioChunksRef.current = [];
      
      let mimeType = 'audio/webm';
      if (MediaRecorder.isTypeSupported('audio/webm')) {
        mimeType = 'audio/webm';
      } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
        mimeType = 'audio/ogg';
      } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
        mimeType = 'audio/mp4';
      } else if (MediaRecorder.isTypeSupported('audio/wav')) {
        mimeType = 'audio/wav';
      }
      
      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const segmentBlob = new Blob(audioChunksRef.current, { type: mimeType });
        setRecordedBlobs(prev => [...prev, segmentBlob]);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start(250);
      setIsRecording(true);
      setRecordingState('recording');
      handleLocalUserTyping('recording voice message');
    } catch (err: any) {
      console.warn("Could not start physical mic recording:", err);
      setIsRecording(true);
      setRecordingState('recording');
      handleLocalUserTyping('recording voice message');
    }
  };

  const pauseRecordingAudio = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.requestData();
      } catch {}
      mediaRecorderRef.current.pause();
      setRecordingState('paused');
    } else if (isRecording) {
      setRecordingState('paused');
    }
  };

  const deleteRecordingAudio = () => {
    triggerHaptic('destructive');
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch (e) {}
    }
    if (recordingStream) {
      try {
        recordingStream.getTracks().forEach(track => track.stop());
      } catch (e) {}
      setRecordingStream(null);
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (previewIntervalRef.current) {
      clearInterval(previewIntervalRef.current);
      previewIntervalRef.current = null;
    }
    
    setIsRecording(false);
    setIsRecordingLocked(false);
    setMicDragOffsetX(0);
    setMicDragOffsetY(0);
    setRecordingState('idle');
    setRecordedBlobs([]);
    setRecordingDuration(0);
    setIsPreviewPlaying(false);
    setPreviewCurrentTime(0);
  };

  const handleTogglePreviewPlay = () => {
    triggerHaptic('light');
    if (isPreviewPlaying) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setIsPreviewPlaying(false);
      if (previewIntervalRef.current) {
        clearInterval(previewIntervalRef.current);
        previewIntervalRef.current = null;
      }
    } else {
      const mimeType = mediaRecorderRef.current?.mimeType || 'audio/webm';
      const chunks = [...recordedBlobs, ...audioChunksRef.current];
      if (chunks.length === 0) return;
      const combinedBlob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(combinedBlob);
      const audio = new Audio(url);
      previewAudioRef.current = audio;

      audio.currentTime = previewCurrentTime >= recordingDuration ? 0 : previewCurrentTime;
      audio.play().catch(e => console.warn("Failed to play preview audio:", e));
      setIsPreviewPlaying(true);

      if (previewIntervalRef.current) clearInterval(previewIntervalRef.current);
      previewIntervalRef.current = window.setInterval(() => {
        if (audio.ended) {
          setIsPreviewPlaying(false);
          setPreviewCurrentTime(0);
          if (previewIntervalRef.current) {
            clearInterval(previewIntervalRef.current);
            previewIntervalRef.current = null;
          }
        } else {
          setPreviewCurrentTime(audio.currentTime);
        }
      }, 60);
    }
  };

  const handleSeekPreview = (timeSecs: number) => {
    const safe = Math.max(0, Math.min(recordingDuration || 0, timeSecs));
    setPreviewCurrentTime(safe);
    if (previewAudioRef.current) {
      try {
        previewAudioRef.current.currentTime = safe;
      } catch {}
    }
  };

  const sendRecordedVoiceMessage = async () => {
    triggerHaptic('send');
    if (mediaRecorderRef.current && (mediaRecorderRef.current.state === 'recording' || mediaRecorderRef.current.state === 'paused')) {
      mediaRecorderRef.current.onstop = async () => {
        const mimeType = mediaRecorderRef.current?.mimeType || 'audio/webm';
        const finalSegmentBlob = new Blob(audioChunksRef.current, { type: mimeType });
        const allBlobs = [...recordedBlobs, finalSegmentBlob].filter((b) => b.size > 0);
        await processAndSendVoiceBlobs(allBlobs);
      };
      mediaRecorderRef.current.stop();
    } else {
      const fallbackBlobs = [...recordedBlobs, ...(audioChunksRef.current.length > 0 ? [new Blob(audioChunksRef.current, { type: mediaRecorderRef.current?.mimeType || 'audio/webm' })] : [])].filter((b) => b.size > 0);
      await processAndSendVoiceBlobs(fallbackBlobs);
    }
  };

  const processAndSendVoiceBlobs = async (blobsToCombine: Blob[]) => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (previewIntervalRef.current) {
      clearInterval(previewIntervalRef.current);
      previewIntervalRef.current = null;
    }

    if (blobsToCombine.length === 0) {
      if (recordingStream) {
        try {
          recordingStream.getTracks().forEach(track => track.stop());
        } catch (e) {}
        setRecordingStream(null);
      }
      setIsRecording(false);
      setRecordingState('idle');
      setRecordingDuration(0);
      return;
    }

    const finalBlob = new Blob(blobsToCombine, { type: 'audio/mpeg' });
    
    const reader = new FileReader();
    reader.readAsDataURL(finalBlob);
    reader.onloadend = async () => {
      let base64Audio = reader.result as string;
      if (base64Audio.startsWith('data:audio/webm')) {
        base64Audio = base64Audio.replace('data:audio/webm', 'data:audio/mpeg');
      } else if (base64Audio.startsWith('data:video/webm')) {
        base64Audio = base64Audio.replace('data:video/webm', 'data:audio/mpeg');
      } else if (base64Audio.startsWith('data:audio/ogg')) {
        base64Audio = base64Audio.replace('data:audio/ogg', 'data:audio/mpeg');
      }

      await handleSendVoiceMessage(recordingDuration, finalBlob, base64Audio);
      
      if (recordingStream) {
        try {
          recordingStream.getTracks().forEach(track => track.stop());
        } catch (e) {}
        setRecordingStream(null);
      }
      setIsRecording(false);
      setIsRecordingLocked(false);
      setMicDragOffsetX(0);
      setMicDragOffsetY(0);
      setRecordingState('idle');
      setRecordedBlobs([]);
      setRecordingDuration(0);
      setIsPreviewPlaying(false);
      setPreviewCurrentTime(0);
    };
  };

  const stopRecordingAudio = () => {
    sendRecordedVoiceMessage();
  };

  // Edit Message
  const handleTriggerEdit = (msg: any) => {
    setEditingMessageId(msg.id);
    setEditingText(msg.text);
  };

  const handleSaveEdit = async () => {
    if (!editingMessageId || !activeChat) return;
    const msgId = parseInt(editingMessageId);
    if (isNaN(msgId)) return;

    try {
      await editMessage({
        messageId: msgId,
        content: editingText
      });
      // Locally update state text
      setMessages(prev => prev.map(m => m.id === editingMessageId ? { ...m, text: editingText, isEdited: true } : m));
    } catch (err) {
      console.error("Failed to edit message via API, doing local overwrite only:", err);
      setMessages(prev => prev.map(m => m.id === editingMessageId ? { ...m, text: editingText } : m));
    } finally {
      setEditingMessageId(null);
      setEditingText('');
    }
  };

  // Delete Message Hook
  const handleDeleteMessageCheck = async (msgIdStr: string) => {
    if (!activeChat) return;
    triggerHaptic('destructive');
    const localMatch = messages.find(m => String(m.id) === String(msgIdStr));
    if (localMatch?.isQueuedOutbox || localMatch?.status === 'failed') {
      await removeQueuedMessage(String(msgIdStr));
      setMessages(prev => {
        const next = prev.filter(m => String(m.id) !== String(msgIdStr));
        saveData(STORES.MESSAGES, { chatId: activeChat.id, list: next }).catch(() => {});
        return next;
      });
      return;
    }

    const msgId = parseInt(msgIdStr);
    if (isNaN(msgId)) {
      // Local removal only if it is a random generated mock ID
      await removeQueuedMessage(String(msgIdStr));
      setMessages(prev => prev.filter(m => m.id !== msgIdStr));
      return;
    }

    try {
      await deleteMessage(msgId);
      // Remove it or update its display
      setMessages(prev => prev.map(m => m.id === msgIdStr ? { ...m, text: "[Message deleted]", isDeleted: true } : m));
    } catch (err) {
      console.error("Failed to delete from server, applying local deletion:", err);
      setMessages(prev => prev.filter(m => m.id !== msgIdStr));
    }
  };

  // Click handler to scroll to and highlight a referenced reply message for 3 seconds
  const handleReplyClick = (referencedId: string) => {
    const el = document.getElementById(`msg-${referencedId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMessageId(referencedId);
      setTimeout(() => {
        setHighlightedMessageId(null);
      }, 3000);
    } else {
      triggerToast("Referenced message could not be loaded on active screen");
    }
  };

  // Initiate reply function
  const handleInitiateReply = (msg: any) => {
    setReplyTo(buildReplyPreview(msg));
  };

  const lastTypingSentRef = useRef<number>(0);

  // Send typing status throttled at once per 10 seconds while typing
  const handleLocalUserTyping = (action: string = 'typing') => {
    if (!activeChat) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current > 10000 || action !== 'typing') {
      lastTypingSentRef.current = now;
      sendTypingStatus(parseInt(activeChat.id), action).catch(err => {
        console.warn("Typing API endpoint returned error:", err.message);
      });
    }
  };

  const triggerToast = (_msg: string) => {
    // Bottom chat update popup toast intentionally disabled
  };

  const handleMessagesScroll = () => {
    const container = scrollRef.current;
    if (!container) return;

    const isAtBottom = container.scrollHeight - container.scrollTop <= container.clientHeight + 100;
    if (!isAtBottom) {
      shouldSnapToBottomRef.current = false;
    }
    setShowScrollButton(!isAtBottom);

    // Find all message items in view
    const messageElements = container.querySelectorAll("[id^='msg-']");
    let currentInViewMessageId: string | null = null;
    const containerRect = container.getBoundingClientRect();

    for (let el of Array.from(messageElements) as HTMLElement[]) {
      const rect = el.getBoundingClientRect();
      // If the message is visible in the container viewport
      if (rect.top >= containerRect.top - 20 && rect.bottom <= containerRect.bottom + 100) {
        currentInViewMessageId = el.id.replace("msg-", "");
        break;
      }
    }

    if (!currentInViewMessageId && messageElements.length > 0) {
      currentInViewMessageId = (messageElements[0] as HTMLElement).id.replace("msg-", "");
    }

    if (currentInViewMessageId) {
      const msg = messages.find(m => String(m.id) === String(currentInViewMessageId));
      if (msg) {
        const msgDateStr = parseServerDate(msg.sentAt).toDateString();
        setActiveScrollDate(msgDateStr);
        setShowDateBadge(true);

        if (dateBadgeTimeoutRef.current) {
          clearTimeout(dateBadgeTimeoutRef.current);
        }
        dateBadgeTimeoutRef.current = setTimeout(() => {
          setShowDateBadge(false);
        }, 1500);
      }
    }
  };

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }
  };

  const handleMessagePressStart = (e: any, msgId: string) => {
    if (longPressTimersRef.current[msgId]) {
      clearTimeout(longPressTimersRef.current[msgId]);
      delete longPressTimersRef.current[msgId];
    }
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    // Hold reference to the target element
    const currentTarget = e.currentTarget;
    
    touchStartPosRef.current = { clientX, clientY };
    swipeTriggeredRef.current = false;
    setSwipingMessageId(msgId);
    
    longPressTimersRef.current[msgId] = setTimeout(() => {
      if (currentTarget) {
        const rect = currentTarget.getBoundingClientRect();
        setPressedMessageRect(rect);
      }
      setOverlayMessageId(msgId);
    }, 1000);
  };

  const handleMessageMove = (e: any, msgId: string) => {
    if (!touchStartPosRef.current) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    const diffX = clientX - touchStartPosRef.current.clientX;
    const diffY = clientY - touchStartPosRef.current.clientY;
    const deltaX = Math.abs(diffX);
    const deltaY = Math.abs(diffY);
    
    if (deltaX > 10 || deltaY > 10) {
      if (longPressTimersRef.current[msgId]) {
        clearTimeout(longPressTimersRef.current[msgId]);
        delete longPressTimersRef.current[msgId];
      }
    }

    const msg = messages.find(m => m.id === msgId);
    if (!msg) return;

    // Check direction constraint:
    // Left swipe for isMe (diffX < 0)
    // Right swipe for !isMe (diffX > 0)
    const isMe = msg.isMe;
    const allowedSwipe = (isMe && diffX < 0) || (!isMe && diffX > 0);

    if (allowedSwipe && deltaX > 15) {
      // Limit/cap translation
      const cappedOffset = isMe ? Math.max(-80, diffX) : Math.min(80, diffX);
      setSwipeOffset(cappedOffset);

      if (deltaX > 55 && !swipeTriggeredRef.current) {
        swipeTriggeredRef.current = true;
        setReplyTo(buildReplyPreview(msg));
        setTimeout(() => {
          messageInputRef.current?.focus();
        }, 100);
        
        // Auto pull-back after triggering reply animation
        setTimeout(() => {
          setSwipeOffset(0);
          setSwipingMessageId(null);
        }, 150);
      }
    } else {
      setSwipeOffset(0);
    }
  };

  const handleMessagePressEnd = (msgId: string) => {
    touchStartPosRef.current = null;
    setSwipingMessageId(null);
    setSwipeOffset(0);
    if (longPressTimersRef.current[msgId]) {
      clearTimeout(longPressTimersRef.current[msgId]);
      delete longPressTimersRef.current[msgId];
    }
  };

  const handleOverlayDelete = async (msgId: string) => {
    try {
      await handleDeleteMessageCheck(msgId);
    } catch (err) {
      console.error("Error deleting from overlay select", err);
    }
    setOverlayMessageId(null);
  };

  const isFlushingOutboxRef = useRef(false);
  const inFlightResendIdsRef = useRef<Set<string>>(new Set());

  const resolveMessageTypeEnum = (uiType: string): number => {
    if (uiType === 'image') return MessageType.Image;
    if (uiType === 'audio') return MessageType.Audio;
    if (uiType === 'video') return MessageType.Video;
    if (uiType === 'file') return MessageType.File;
    return MessageType.Text;
  };

  const applyResendSuccess = async (item: QueuedOutgoingMessage, extracted: any) => {
    await removeQueuedMessage(item.tempId);
    const resolvedReplyId = extracted.replyMessageId ?? extracted.replyToMessageId ?? item.replyToMessageId;
    const isCurrentChat = String(activeChatRef.current?.id || '') === String(item.chatId);

    if (isCurrentChat) {
      setMessages(prev => {
        const alreadyFromSignalR =
          extracted.id &&
          (signalRMsgIdsRef.current.has(extracted.id) ||
            prev.some(m => String(m.id) === String(extracted.id) && !m.pending && String(m.id) !== String(item.tempId)));
        const next = alreadyFromSignalR
          ? prev.filter(m => String(m.id) !== String(item.tempId))
          : prev.map(m => String(m.id) === String(item.tempId) ? {
              ...m,
              id: extracted.id || m.id,
              text: extracted.content || m.text,
              time: extracted.time,
              sentAt: extracted.sentAt,
              replyMessageId: resolvedReplyId,
              replyToMessageId: resolvedReplyId,
              replyTo: extracted.replyTo || item.replyTo || m.replyTo,
              mediaUrl: extracted.attachments && extracted.attachments.length > 0 ? getAttachmentFilePointer(extracted.attachments[0]) : m.mediaUrl,
              attachments: extracted.attachments && extracted.attachments.length > 0 ? extracted.attachments : m.attachments,
              status: 'sent',
              error: false,
              pending: false,
              isQueuedOutbox: false,
            } : m);
        saveData(STORES.MESSAGES, { chatId: item.chatId, list: next }).catch(() => {});
        return next;
      });
      if (extracted.attachments && extracted.attachments.length > 0) {
        prefetchChatMedia([{ attachments: extracted.attachments }], item.chatId);
      }
    } else {
      try {
        const cached: any = await getData(STORES.MESSAGES, item.chatId);
        if (Array.isArray(cached?.list)) {
          const next = cached.list.map((m: any) =>
            String(m.id) === String(item.tempId)
              ? {
                  ...m,
                  id: extracted.id || m.id,
                  text: extracted.content || m.text,
                  time: extracted.time,
                  sentAt: extracted.sentAt,
                  replyMessageId: resolvedReplyId,
                  replyToMessageId: resolvedReplyId,
                  replyTo: extracted.replyTo || item.replyTo || m.replyTo,
                  mediaUrl: extracted.attachments && extracted.attachments.length > 0 ? getAttachmentFilePointer(extracted.attachments[0]) : m.mediaUrl,
                  attachments: extracted.attachments && extracted.attachments.length > 0 ? extracted.attachments : m.attachments,
                  status: 'sent',
                  error: false,
                  pending: false,
                  isQueuedOutbox: false,
                }
              : m
          );
          await saveData(STORES.MESSAGES, { chatId: item.chatId, list: next });
        }
      } catch {
        // ignore cache update error
      }
    }

    if (!(extracted.id && signalRMsgIdsRef.current.has(extracted.id))) {
      setLocalChatList(prevList => {
        let updatedItem: any = null;
        const nextList = prevList.map(c => {
          if (String(c.id) === String(item.chatId)) {
            updatedItem = {
              ...c,
              lastMessage: getDescriptiveLastMessage({
                ...(extracted.raw || {}),
                content: extracted.content ?? item.content,
                type: extracted.type ?? item.type,
                attachments: (extracted.attachments && extracted.attachments.length > 0)
                  ? extracted.attachments
                  : item.attachments,
              }) || item.content,
              time: formatLastMessageTime(extracted.sentAt),
              lastMessageSenderId: currentUserId || 0,
              lastMessageSentAt: extracted.sentAt
            };
            saveData(STORES.CHATS, updatedItem).catch(() => {});
            return updatedItem;
          }
          return c;
        });
        if (updatedItem) {
          return [updatedItem, ...nextList.filter(c => String(c.id) !== String(item.chatId))];
        }
        return nextList;
      });
    }
  };

  const handleResendMessage = async (msg: any) => {
    const targetId = String(msg.id);
    if (inFlightResendIdsRef.current.has(targetId) || !activeChat) return;
    inFlightResendIdsRef.current.add(targetId);

    triggerHaptic('send');
    setMessages(prev => prev.map(m => String(m.id) === targetId ? { ...m, status: 'sending', error: false, pending: true } : m));
    setOverlayMessageId(null);

    const rawMsgReplyId = msg.replyMessageId ?? msg.ReplyMessageId ?? msg.replyToMessageId ?? msg.ReplyToMessageId ?? msg.replyTo?.id;
    const validReplyId = rawMsgReplyId && Number(rawMsgReplyId) > 0 ? Number(rawMsgReplyId) : undefined;
    const uiType = (msg.type === 'image' || msg.type === 'audio' || msg.type === 'video' || msg.type === 'file') ? msg.type : 'text';
    const queueItem: QueuedOutgoingMessage = {
      tempId: targetId,
      chatId: String(activeChat.id),
      content: msg.text || '',
      type: resolveMessageTypeEnum(uiType),
      uiType,
      attachments: msg.attachments || [],
      replyToMessageId: validReplyId,
      replyTo: msg.replyTo,
      sentAt: msg.sentAt || getServerTime().toISOString(),
      time: msg.time || '',
      createdAt: Date.now(),
    };

    try {
      const res = await sendMessage({
        chatId: Number(activeChat.id),
        content: queueItem.content,
        type: queueItem.type,
        attachments: queueItem.attachments,
        replyToMessageId: validReplyId
      });
      const extracted = extractServerMessageData(res);
      if (extracted) {
        triggerHaptic('success');
        playNotificationSound('messageSent');
        await applyResendSuccess(queueItem, extracted);
      } else {
        triggerHaptic('error');
        await enqueueFailedMessage(queueItem);
        setMessages(prev => prev.map(m => String(m.id) === targetId ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m));
      }
    } catch (e) {
      triggerHaptic('error');
      await enqueueFailedMessage(queueItem);
      setMessages(prev => prev.map(m => String(m.id) === targetId ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m));
    } finally {
      inFlightResendIdsRef.current.delete(targetId);
    }
  };

  // Automatically retry queued failed messages whenever an internet connection is detected
  const flushFailedOutboxRef = useRef<() => Promise<void>>(async () => {});
  flushFailedOutboxRef.current = async () => {
    if (isFlushingOutboxRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (!localStorage.getItem('auth_token')) return;

    const queue = await getQueuedMessages();
    if (queue.length === 0) return;

    isFlushingOutboxRef.current = true;
    try {
      for (const item of queue) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
        if (!localStorage.getItem('auth_token')) break;
        if (inFlightResendIdsRef.current.has(item.tempId)) continue;

        inFlightResendIdsRef.current.add(item.tempId);
        const isCurrentChat = String(activeChatRef.current?.id || '') === String(item.chatId);
        if (isCurrentChat) {
          setMessages(prev => prev.map(m => String(m.id) === String(item.tempId) ? { ...m, status: 'sending', error: false, pending: true } : m));
        }

        try {
          const res = await sendMessage({
            chatId: Number(item.chatId),
            content: item.content,
            type: item.type,
            attachments: item.attachments || [],
            replyToMessageId: item.replyToMessageId,
          });
          const extracted = extractServerMessageData(res);
          if (extracted) {
            playNotificationSound('messageSent');
            await applyResendSuccess(item, extracted);
          } else {
            if (isCurrentChat) {
              setMessages(prev => prev.map(m => String(m.id) === String(item.tempId) ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m));
            }
          }
        } catch (err: any) {
          const httpStatus = err?.response?.status;
          if (isCurrentChat) {
            setMessages(prev => prev.map(m => String(m.id) === String(item.tempId) ? { ...m, status: 'failed', error: true, pending: false, isQueuedOutbox: true } : m));
          }
          // Stop batch on auth failure or lost connection; keep item queued for next reconnect
          if (httpStatus === 401 || httpStatus === 403 || !err?.response || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
            break;
          }
        } finally {
          inFlightResendIdsRef.current.delete(item.tempId);
        }
      }
    } finally {
      isFlushingOutboxRef.current = false;
    }
  };

  useEffect(() => {
    let timer: number | null = null;
    const scheduleFlush = (delayMs: number) => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        if (navigator.onLine !== false) {
          flushFailedOutboxRef.current();
        }
      }, delayMs);
    };

    const handleOnline = () => {
      scheduleFlush(1200);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        scheduleFlush(1000);
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    // Flush any unsent messages saved from an earlier offline session on mount
    if (navigator.onLine !== false) {
      scheduleFlush(1500);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  const hasMediaOrDocument = (msg: any): boolean => {
    if (!msg) return false;
    const atts = msg.attachments || msg.Attachments || [];
    if (Array.isArray(atts) && atts.length > 0) return true;
    if (msg.mediaUrl) return true;
    const rawType = msg.type;
    if (
      rawType === 'image' ||
      rawType === 'video' ||
      rawType === 'audio' ||
      rawType === 'file' ||
      rawType === MessageType.Image ||
      rawType === MessageType.Video ||
      rawType === MessageType.Audio ||
      rawType === MessageType.File ||
      rawType === 'Image' ||
      rawType === 'Video' ||
      rawType === 'Audio' ||
      rawType === 'File'
    ) {
      return true;
    }
    return false;
  };

  const handleForwardMessage = async (targetChatId: string) => {
    if (!messageToForward) return;
    if (hasMediaOrDocument(messageToForward)) {
      triggerHaptic('error');
      triggerToast('Messages with media or documents cannot be forwarded');
      setShowForwardDialog(false);
      setMessageToForward(null);
      return;
    }
    triggerHaptic('send');
    
    const parsedChatId = parseInt(targetChatId);
    const targetChatInfo = localChatList.find(c => c.id === targetChatId);
    const targetChatName = targetChatInfo ? targetChatInfo.name : `Chat #${targetChatId}`;

    try {
      let msgTypeNum = MessageType.Text;
      if (messageToForward.type === 'image') msgTypeNum = MessageType.Image;
      else if (messageToForward.type === 'audio') msgTypeNum = MessageType.Audio;

      const apiAttachments = [];
      if (messageToForward.attachments && messageToForward.attachments.length > 0) {
        apiAttachments.push({
          fileName: messageToForward.attachments[0].fileName || 'file',
          filePath: messageToForward.attachments[0].filePath || messageToForward.mediaUrl || '',
          contentType: messageToForward.attachments[0].contentType || 'image/jpeg',
          fileSize: messageToForward.attachments[0].fileSize || 0,
          thumbnailPath: messageToForward.attachments[0].thumbnailPath || ''
        });
      }

      const res = await sendMessage({
        chatId: parsedChatId,
        content: messageToForward.text || '',
        type: msgTypeNum,
        attachments: apiAttachments
      });

      const extracted = extractServerMessageData(res);
      if (extracted) {
        triggerHaptic('success');
        setLocalChatList(prevList => {
          let updatedItem: any = null;
          const nextList = prevList.map(c => {
            if (c.id === targetChatId) {
              updatedItem = {
                ...c,
                lastMessage: getDescriptiveLastMessage({
                  ...(extracted.raw || {}),
                  content: extracted.content ?? messageToForward.text,
                  type: extracted.type ?? msgTypeNum,
                  attachments: (extracted.attachments && extracted.attachments.length > 0)
                    ? extracted.attachments
                    : apiAttachments,
                }) || messageToForward.text,
                time: formatLastMessageTime(extracted.sentAt),
                lastMessageSenderId: currentUserId || 0,
                lastMessageSentAt: extracted.sentAt
              };
              saveData(STORES.CHATS, updatedItem).catch(() => {});
              return updatedItem;
            }
            return c;
          });
          if (updatedItem) {
            return [updatedItem, ...nextList.filter(c => c.id !== targetChatId)];
          }
          return nextList;
        });
      }

      triggerToast(`Forwarded to ${targetChatName}!`);
    } catch (err) {
      console.error("Failed to forward, showing offline simulation:", err);
      triggerToast(`Forwarded to ${targetChatName} (Offline Mode)!`);
    } finally {
      setShowForwardDialog(false);
      setMessageToForward(null);
    }
  };

  const handleRedirectToUserDirectChat = async (pId: number, pName: string) => {
    if (pId === currentUserId) return; // Don't chat with oneself
    setShowChatInfo(false); // Close the chat info modal
    
    // Check if there is already an existing direct chat with this user
    const existingDirectChat = localChatList.find(c => !c.isGroup && c.participants.some(p => (p.personId || p.PersonId) === pId));
    if (existingDirectChat) {
      setActiveChat(existingDirectChat);
      return;
    }

    // Otherwise, create a new direct chat
    try {
      const res = await createDirectChat(pId);
      console.log('CreateDirectChatDto Success via Redirect:', res);
      
      const chats = await fetchChats();
      const newChat = chats?.find((c: any) => c.id === res.id?.toString() || c.id === res.Id?.toString()) 
         || {
           id: res.id?.toString() ?? res.Id?.toString(),
           name: res.name || res.Name || pName,
           lastMessage: '',
           time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
           unread: 0,
           isGroup: false,
           participants: res.participants || res.Participants || []
         };
      setActiveChat(newChat);
    } catch (err) {
      console.error("Failed to redirect or create direct chat:", err);
    }
  };

  // Group Participant - Remove
  const handleRemoveParticipant = async (recipientId: number) => {
    if (!activeChat) return;
    setIsManagingParticipants(true);
    try {
      await removeParticipant(parseInt(activeChat.id), recipientId);
      // Remove from state participants lists
      const updatedParticipants = activeChat.participants.filter(p => (p.personId || p.PersonId) !== recipientId);
      setActiveChat({
        ...activeChat,
        participants: updatedParticipants
      });
    } catch (err) {
      console.error("Could not remove participant", err);
      alert("Error removing participant. Verify if you have sufficient permissions.");
    } finally {
      setIsManagingParticipants(false);
    }
  };

  // Group Participant - Add
  const handleAddParticipant = async (recipientIdNum: number) => {
    if (!activeChat) return;

    setIsManagingParticipants(true);
    try {
      await addParticipants(parseInt(activeChat.id), [recipientIdNum]);
      // Update state
      const personInfo = availablePersons.find(p => (p.id || p.Id) === recipientIdNum);
      const updatedParticipants = [...activeChat.participants, {
        personId: recipientIdNum,
        fullName: personInfo?.name || personInfo?.Name || `User #${recipientIdNum}`,
        isAdmin: false,
        isOnline: false
      }];
      setActiveChat({
        ...activeChat,
        participants: updatedParticipants
      });
    } catch (err) {
      console.error("Could not add participant", err);
      alert("Error adding participant. Make sure user exists.");
    } finally {
      setIsManagingParticipants(false);
    }
  };

  // Group Participants - Add List
  const handleAddParticipantsList = async (recipientIds: number[]) => {
    if (!activeChat || recipientIds.length === 0) return;

    setIsManagingParticipants(true);
    try {
      await addParticipants(parseInt(activeChat.id), recipientIds);
      // Map all added participants:
      const newParticipants = recipientIds.map(id => {
        const personInfo = availablePersons.find(p => (p.id || p.Id) === id);
        return {
          personId: id,
          fullName: personInfo?.name || personInfo?.Name || `User #${id}`,
          isAdmin: false,
          isOnline: false
        };
      });
      const updatedParticipants = [...activeChat.participants, ...newParticipants];
      setActiveChat({
        ...activeChat,
        participants: updatedParticipants
      });
      // Clear selection
      setSelectedToAdd([]);
    } catch (err) {
      console.error("Could not add participants list", err);
      alert("Error adding participants. Make sure selected users exist.");
    } finally {
      setIsManagingParticipants(false);
    }
  };

  const handleUpdateGroupChat = async () => {
    if (!editGroupName.trim()) {
      alert("Group name is required");
      return;
    }
    setIsUpdatingGroup(true);
    try {
      const parsedId = parseInt(activeChat.id);
      await updateGroupChat(
        parsedId,
        editGroupName,
        editGroupDescription || '',
        editGroupImage
      );

      // Successfully updated! Update activeChat state
      const updatedChat = {
        ...activeChat,
        name: editGroupName,
        description: editGroupDescription || '',
      };
      
      try {
        const freshDetails = await getChatById(parsedId);
        if (freshDetails) {
          updatedChat.name = freshDetails.name || editGroupName;
          updatedChat.description = freshDetails.description || editGroupDescription;
        }
      } catch (e) {
        console.warn("Could not refetch details for active room", e);
      }

      setActiveChat(updatedChat);
      setIsEditingGroupChat(false);
      await fetchChats(); // Refetch list to synchronize chat cards name and icons
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || "Failed to update group chat");
    } finally {
      setIsUpdatingGroup(false);
    }
  };

  const handleDeleteChat = async () => {
    setIsDeletingChat(true);
    try {
      const parsedId = parseInt(activeChat.id);
      await deleteChat(parsedId);
      
      setActiveChat(null);
      setShowChatInfo(false);
      setShowDeleteConfirm(false);
      await fetchChats();
      if (onRefreshPage) {
        onRefreshPage();
      }
    } catch (err: any) {
      alert(err?.response?.data?.message || err?.message || "Failed to delete chat room");
    } finally {
      setIsDeletingChat(false);
    }
  };

  const rawOverlayMsg = overlayMessageId ? messages.find(m => String(m.id) === String(overlayMessageId)) : null;
  const overlayMsg = useMemo(() => {
    if (!rawOverlayMsg) return null;
    const replyId =
      rawOverlayMsg.replyMessageId ??
      rawOverlayMsg.ReplyMessageId ??
      rawOverlayMsg.replyToMessageId ??
      rawOverlayMsg.ReplyToMessageId ??
      rawOverlayMsg.replyTo?.id ??
      rawOverlayMsg.ReplyTo?.Id;
    if (replyId && replyId !== 0 && replyId !== '0') {
      const refMsg = messages.find(m => String(m.id) === String(replyId));
      if (refMsg) {
        return {
          ...rawOverlayMsg,
          replyTo: buildReplyPreview(refMsg, refMsg.isMe ? 'You' : refMsg.senderName, String(replyId))
        };
      } else {
        const replyObj = rawOverlayMsg.replyTo || rawOverlayMsg.ReplyTo;
        return {
          ...rawOverlayMsg,
          replyTo: buildReplyPreview(replyObj, replyObj?.senderName || replyObj?.SenderName, String(replyId))
        };
      }
    }
    return rawOverlayMsg;
  }, [rawOverlayMsg, messages]);

  useEffect(() => {
    if (!replyTo?.id) return;
    const refMsg = messages.find((m) => String(m.id) === String(replyTo.id));
    if (!refMsg) return;
    const latest = buildReplyPreview(refMsg, replyTo.senderName, String(replyTo.id));
    if (
      latest.mediaKind !== replyTo.mediaKind ||
      latest.thumbUrl !== replyTo.thumbUrl ||
      latest.videoFileName !== replyTo.videoFileName ||
      latest.contentType !== replyTo.contentType
    ) {
      setReplyTo(latest);
    }
  }, [messages, replyTo?.id, replyTo?.mediaKind, replyTo?.thumbUrl, replyTo?.videoFileName, replyTo?.contentType, replyTo?.senderName]);

  const exportChatHistory = () => {
    if (!activeChat) return;
    const history = messages.map(msg => {
      const time = new Date(msg.sentAt).toLocaleString();
      const sender = msg.isMe ? 'Me' : msg.senderName;
      return `[${time}] ${sender}: ${msg.text || (msg.type === 'image' ? '[Image]' : msg.type === 'audio' ? '[Voice Message]' : '[Attachment]')}`;
    }).join('\n');

    const blob = new Blob([history], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chat_export_${activeChat.name.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isViewActive && callState === 'idle') {
    return null;
  }

  return (
    <div className={isViewActive ? "absolute inset-0 flex flex-col bg-[#F0F2F5] dark:bg-[#0c0c0e] text-zinc-800 dark:text-zinc-200" : ""}>
      {isViewActive && (
        <>
          <AnimatePresence initial={false} mode="wait">
        {!activeChat ? (
          <motion.div 
            key="chatList"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            className="flex flex-col h-full w-full relative pb-0 bg-white dark:bg-zinc-950"
          >
            <div className="px-4 pt-2 pb-2.5 bg-white dark:bg-zinc-950 border-b border-zinc-100 dark:border-zinc-900 shrink-0">
              {chatActionSheetChat ? (
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setChatActionSheetChat(null);
                      }}
                      className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer shrink-0"
                      title="Cancel selection"
                      aria-label="Cancel selection"
                    >
                      <ArrowLeft size={21} />
                    </button>
                    <p className="text-lg font-extrabold text-zinc-900 dark:text-zinc-100 truncate">
                      {chatActionSheetChat.name}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const target = chatActionSheetChat;
                        triggerHaptic('light');
                        setChatActionSheetChat(null);
                        const nowPinned = togglePinChat(target.id);
                        triggerToast(nowPinned ? 'Chat pinned' : 'Chat unpinned');
                      }}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer"
                      title={pinnedChatIds.includes(String(chatActionSheetChat.id)) ? 'Unpin chat' : 'Pin chat'}
                      aria-label={pinnedChatIds.includes(String(chatActionSheetChat.id)) ? 'Unpin chat' : 'Pin chat'}
                    >
                      <WhatsAppPinIcon
                        size={19}
                        slashed={pinnedChatIds.includes(String(chatActionSheetChat.id))}
                        className={pinnedChatIds.includes(String(chatActionSheetChat.id)) ? 'text-zinc-600 dark:text-zinc-300' : 'text-[#00A884]'}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = chatActionSheetChat;
                        triggerHaptic('light');
                        setChatActionSheetChat(null);
                        setThemeEditorTarget({ id: String(target.id), name: target.name });
                      }}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer"
                      title="Chat theme & wallpaper"
                      aria-label="Chat theme and wallpaper"
                    >
                      <Palette size={19} />
                    </button>
                    {chatActionSheetChat.unread > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = chatActionSheetChat;
                          triggerHaptic('light');
                          setChatActionSheetChat(null);
                          markChatRead(target.id);
                          triggerToast('Marked as read');
                        }}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer"
                        title="Mark as read"
                        aria-label="Mark as read"
                      >
                        <CheckCheck size={19} />
                      </button>
                    )}
                  </div>
                </div>
              ) : isSearchChatsOpen ? (
                <div className="flex items-center gap-2 mb-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSearchChatsOpen(false);
                      setSearchQuery('');
                    }}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                    aria-label="Close search"
                  >
                    <ArrowLeft size={20} />
                  </button>
                  <div className="relative flex-1">
                    <input
                      type="search"
                      autoFocus
                      autoComplete="off"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search chats..."
                      className="w-full bg-zinc-100 dark:bg-zinc-800 py-2 pl-4 pr-9 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-[#00A884]/40 transition-all rounded-full placeholder-zinc-500 dark:placeholder-zinc-400"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                        aria-label="Clear search"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-3xl font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <MessageCircle size={26} /> Chats
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setIsSearchChatsOpen(true);
                    }}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer"
                    title="Search chats"
                    aria-label="Search chats"
                  >
                    <Search size={21} />
                  </button>
                </div>
              )}

              {/* WhatsApp-style filter tags beneath Chats header */}
              {(() => {
                const unreadChatsCount = localChatList.filter(
                  (c) => c.unread > 0 && c.lastMessageSenderId !== currentUserId
                ).length;
                const tabs: { id: 'all' | 'unread' | 'groups'; label: string }[] = [
                  { id: 'all', label: 'All' },
                  { id: 'unread', label: unreadChatsCount > 0 ? `Unread ${unreadChatsCount}` : 'Unread' },
                  { id: 'groups', label: 'Groups' },
                ];
                return (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {tabs.map((tab) => {
                      const active = chatFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setChatFilter(tab.id);
                          }}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors shrink-0 cursor-pointer border ${
                            active
                              ? 'bg-[#D9FDD3] text-[#005C4B] border-black dark:bg-[#0A332C] dark:text-[#25D366] dark:border-white'
                              : 'bg-zinc-100 text-zinc-600 border-transparent hover:bg-zinc-200/80 dark:bg-zinc-800/90 dark:text-zinc-300 dark:hover:bg-zinc-700'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Snapchat-style Pull to Refresh Indicator with 50:50 Sliding Bar */}
            {isRefreshing && (
              <div className="h-1 w-full bg-zinc-200 dark:bg-zinc-850 relative overflow-hidden shrink-0 z-[120]">
                <div 
                  className="h-full w-full absolute animate-snap-loading" 
                  style={{ background: 'linear-gradient(to right, #000000 0%, #000000 50%, #949499 50%, #949499 100%)' }}
                />
              </div>
            )}

            <div 
              className="overflow-hidden transition-all duration-150 flex items-center justify-center bg-zinc-50 border-b border-zinc-100 select-none text-zinc-400 font-bold shrink-0"
              style={{ height: pullDistance > 0 ? `${pullDistance}px` : '0px' }}
            >
              <div className="flex items-center gap-2 text-xs">
                {isRefreshing ? (
                  <div className="h-0" />
                ) : pullDistance >= 50 ? (
                  <>
                    <RefreshCw size={14} className="text-zinc-700 dark:text-zinc-200 animate-spin" />
                    <span className="text-zinc-800 dark:text-zinc-200 uppercase tracking-widest text-[9px] font-black">Release to Refresh</span>
                  </>
                ) : (
                  <div className="flex gap-2 justify-center items-center py-2">
                    <div className="w-2 bg-zinc-400 h-2 rounded-full animate-bounce [animation-duration:0.6s]"></div>
                    <div className="w-2 bg-zinc-500 h-2 rounded-full animate-bounce [animation-duration:0.6s] [animation-delay:0.15s]"></div>
                    <div className="w-2 bg-zinc-700 h-2 rounded-full animate-bounce [animation-duration:0.6s] [animation-delay:0.3s]"></div>
                  </div>
                )}
              </div>
            </div>

            {/* Chat List Wrapper with Loading state */}
            <div 
              ref={listScrollRef}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={() => { pullStartRef.current = null; setPullDistance(0); }}
              className="flex-1 overflow-y-auto w-full border-t border-zinc-100 dark:border-zinc-900 bg-white dark:bg-zinc-950 touch-pan-y pb-28"
            >
              {(() => {
                if (isChatsLoading && !isRefreshing) {
                  return (
                    <div className="flex flex-col items-center justify-center py-20 gap-3 text-zinc-400">
                      <LoaderCircle className="animate-spin text-black dark:text-white" size={32} />
                      <p className="text-xs font-bold uppercase tracking-wider">Syncing Secure Chats...</p>
                    </div>
                  );
                }
                if (localChatList.length === 0) {
                  return (
                    <div className="text-center py-20 px-6 text-zinc-500 text-sm font-medium leading-relaxed max-w-sm mx-auto">
                      No chats initiated yet. Create a group chat or message another user to start a chat
                    </div>
                  );
                }
                const resolveLatestCallForChat = (chat: any) => {
                  const partnerObj = !chat.isGroup
                    ? chat.participants?.find((p: any) => Number(p.personId || p.PersonId || p.id || p.Id) !== Number(currentUserId))
                    : null;
                  const partnerId = partnerObj
                    ? Number(partnerObj.personId || partnerObj.PersonId || partnerObj.id || partnerObj.Id)
                    : Number(chat.personId || chat.PartnerId || chat.partnerId || 0);

                  let latestCall: any = null;
                  let latestCallTs = 0;

                  for (const log of callLogs || []) {
                    if (!log) continue;
                    const logChatId = log.chatId ?? log.ChatId;
                    let matches = false;
                    if (logChatId !== undefined && logChatId !== null && String(logChatId) !== '0' && String(logChatId) === String(chat.id)) {
                      matches = true;
                    } else if (!chat.isGroup && !log.isGroup && partnerId > 0) {
                      const callerId = Number(log.callerPersonId || log.CallerPersonId || 0);
                      const hasPartner = Array.isArray(log.participants) && log.participants.some(
                        (p: any) => Number(p.personId || p.PersonId || p.id || p.Id) === partnerId
                      );
                      if (callerId === partnerId || hasPartner) {
                        matches = true;
                      }
                    }
                    if (!matches) continue;

                    const endedMs = log.endedAt || log.EndedAt ? (parseServerDate(log.endedAt || log.EndedAt).getTime() || 0) : 0;
                    const startedMs = log.startedAt || log.StartedAt ? (parseServerDate(log.startedAt || log.StartedAt).getTime() || 0) : 0;
                    const ts = Math.max(endedMs, startedMs);
                    if (!latestCall || ts >= latestCallTs) {
                      latestCall = log;
                      latestCallTs = ts;
                    }
                  }

                  const rawLastMsg = String(chat.lastMessage || '').trim();
                  const isPlaceholderMsg = !rawLastMsg || rawLastMsg === 'No messages yet' || rawLastMsg === 'Created chat';
                  const msgTs = isPlaceholderMsg ? 0 : (parseServerDate(chat.lastMessageSentAt || 0).getTime() || 0);
                  const useCall = Boolean(latestCall) && (latestCallTs > msgTs || isPlaceholderMsg || msgTs === 0);

                  if (!useCall || !latestCall) {
                    return {
                      showCall: false as const,
                      effectiveSentAt: chat.lastMessageSentAt,
                      effectiveTimeMs: parseServerDate(chat.lastMessageSentAt || 0).getTime() || 0,
                      callInfo: null,
                    };
                  }

                  const callerId = Number(latestCall.callerPersonId || latestCall.CallerPersonId || 0);
                  const isMe = callerId > 0 ? callerId === Number(currentUserId) : !(latestCall.isIncoming || latestCall.IsIncoming);
                  const isVideo = latestCall.type === 2 || latestCall.Type === 2 || String(latestCall.type || latestCall.Type || '').toLowerCase() === 'video';
                  const rawStatus = latestCall.status !== undefined ? latestCall.status : latestCall.Status;
                  const isEnded = rawStatus === 3 || rawStatus === 'Ended' || Boolean(latestCall.endedAt || latestCall.EndedAt);
                  const isMissedStatus = rawStatus === 4 || rawStatus === 'Missed';
                  const isRejectedStatus = rawStatus === 5 || rawStatus === 'Rejected';
                  const isOngoing = !isEnded && !isMissedStatus && !isRejectedStatus && (
                    rawStatus === 0 || rawStatus === 1 || rawStatus === 2 ||
                    rawStatus === 'Initiated' || rawStatus === 'Ringing' || rawStatus === 'Connected' || rawStatus === 'Active'
                  );

                  let label = isVideo ? 'Video call' : 'Voice call';
                  let tone: 'missed' | 'ongoing' | 'normal' = 'normal';

                  if (rawStatus === 2 || rawStatus === 'Connected' || rawStatus === 'Active') {
                    label = isVideo ? 'Ongoing video call' : 'Ongoing voice call';
                    tone = 'ongoing';
                  } else if (isOngoing) {
                    label = isVideo ? 'Ringing video call' : 'Ringing voice call';
                    tone = 'ongoing';
                  } else if (isMissedStatus || (latestCall.isMissed && !isRejectedStatus)) {
                    label = !isMe
                      ? (isVideo ? 'Missed video call' : 'Missed voice call')
                      : (isVideo ? 'No answer · Video call' : 'No answer · Voice call');
                    tone = !isMe ? 'missed' : 'normal';
                  } else if (isRejectedStatus) {
                    label = isVideo ? 'Declined video call' : 'Declined voice call';
                    tone = !isMe ? 'missed' : 'normal';
                  } else {
                    const durSec = Number(latestCall.duration || 0);
                    label = durSec > 0 ? `${isVideo ? 'Video call' : 'Voice call'} · ${formatCallDuration(durSec)}` : (isVideo ? 'Video call' : 'Voice call');
                  }

                  const callSentAt = latestCall.endedAt || latestCall.EndedAt || latestCall.startedAt || latestCall.StartedAt || chat.lastMessageSentAt;
                  return {
                    showCall: true as const,
                    effectiveSentAt: callSentAt,
                    effectiveTimeMs: latestCallTs,
                    callInfo: {
                      label,
                      tone,
                      isVideo,
                      isMissed: tone === 'missed',
                      callerId,
                    },
                  };
                };

                const chatPreviewMap = new Map<string, ReturnType<typeof resolveLatestCallForChat>>();
                for (const chat of localChatList) {
                  chatPreviewMap.set(String(chat.id), resolveLatestCallForChat(chat));
                }

                const filteredChats = [...localChatList]
                  .filter((chat) => {
                    if (chatFilter === 'unread') {
                      if (!(chat.unread > 0 && chat.lastMessageSenderId !== currentUserId)) return false;
                    } else if (chatFilter === 'groups') {
                      if (!chat.isGroup) return false;
                    }
                    if (!searchQuery.trim()) return true;
                    return (chat.name || '').toLowerCase().includes(searchQuery.toLowerCase());
                  })
                  .sort((a, b) => {
                    const aPinIdx = pinnedChatIds.indexOf(String(a.id));
                    const bPinIdx = pinnedChatIds.indexOf(String(b.id));
                    const aPinned = aPinIdx !== -1;
                    const bPinned = bPinIdx !== -1;
                    if (aPinned && !bPinned) return -1;
                    if (!aPinned && bPinned) return 1;
                    if (aPinned && bPinned) return aPinIdx - bPinIdx;
                    const aTime = chatPreviewMap.get(String(a.id))?.effectiveTimeMs ?? (parseServerDate(a.lastMessageSentAt || 0).getTime() || 0);
                    const bTime = chatPreviewMap.get(String(b.id))?.effectiveTimeMs ?? (parseServerDate(b.lastMessageSentAt || 0).getTime() || 0);
                    return bTime - aTime;
                  });

                if (filteredChats.length === 0) {
                  return (
                    <div className="text-center py-20 px-6 text-zinc-400 text-sm font-medium">
                      {searchQuery.trim()
                        ? 'No matching chat rooms found.'
                        : chatFilter === 'unread'
                        ? 'No unread chats.'
                        : chatFilter === 'groups'
                        ? 'No group chats yet.'
                        : 'No matching chat rooms found.'}
                    </div>
                  );
                }

                return filteredChats.map((chat, idx) => {
                  const isPinned = pinnedChatIds.includes(String(chat.id));
                  const preview = chatPreviewMap.get(String(chat.id)) || resolveLatestCallForChat(chat);
                  return (
                  <motion.div 
                    layout
                    key={chat.id ? `chat-item-${chat.id}` : `chat-item-idx-${idx}`} 
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      layout: { type: "spring", stiffness: 350, damping: 28 },
                      opacity: { duration: 0.2 }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      triggerHaptic('medium');
                      setChatActionSheetChat(chat);
                    }}
                    onTouchStart={() => {
                      chatLongPressTriggeredRef.current = false;
                      if (chatLongPressTimerRef.current) window.clearTimeout(chatLongPressTimerRef.current);
                      chatLongPressTimerRef.current = window.setTimeout(() => {
                        chatLongPressTriggeredRef.current = true;
                        triggerHaptic('medium');
                        setChatActionSheetChat(chat);
                      }, 550);
                    }}
                    onTouchEnd={() => {
                      if (chatLongPressTimerRef.current) {
                        window.clearTimeout(chatLongPressTimerRef.current);
                        chatLongPressTimerRef.current = null;
                      }
                    }}
                    onTouchMove={() => {
                      if (chatLongPressTimerRef.current) {
                        window.clearTimeout(chatLongPressTimerRef.current);
                        chatLongPressTimerRef.current = null;
                      }
                    }}
                    onClick={async () => {
                       if (chatLongPressTriggeredRef.current) {
                         chatLongPressTriggeredRef.current = false;
                         return;
                       }
                       if (chatActionSheetChat) {
                         triggerHaptic('light');
                         setChatActionSheetChat(null);
                         return;
                       }
                       setActiveChat({ ...chat, unread: 0 });
                       markChatRead(chat.id);
                       try {
                         const chatIdNum = parseInt(chat.id);
                         if (!isNaN(chatIdNum)) {
                           const res = await getChatById(chatIdNum);
                           if (res) {
                              setActiveChat({
                                id: res.id.toString(),
                                name: res.name || chat.name,
                                lastMessage: res.lastMessage ? getDescriptiveLastMessage(res.lastMessage) : chat.lastMessage,
                                time: formatLastMessageTime(res.lastMessage?.sentAt || res.lastMessage?.SentAt, chat.time),
                                unread: 0,
                                isGroup: !!res.isGroup,
                                description: res.description || chat.description,
                                participants: res.participants || chat.participants,
                                imageUrl: res.imageUrl || res.ImageUrl || res.imgUrl || res.ImgUrl || chat.imageUrl || chat.imgUrl || '',
                                lastMessageSenderId: res.lastMessage ? (res.lastMessage.senderPersonId || res.lastMessage.SenderPersonId || 0) : chat.lastMessageSenderId
                              });
                           }
                         }
                       } catch (e) {
                         console.log("Using cached/local chat data for", chat.id);
                       }
                    }}
                    className={`group/chatrow flex items-center gap-4 p-4 border-b border-zinc-100 dark:border-zinc-900 cursor-pointer transition-colors ${
                      String(chatActionSheetChat?.id || '') === String(chat.id)
                        ? 'bg-[#00A884]/12 dark:bg-[#00A884]/20'
                        : isPinned
                        ? 'bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/70 active:bg-zinc-100 dark:active:bg-zinc-800'
                        : 'bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-900 active:bg-zinc-100 dark:active:bg-zinc-800'
                    }`}
                  >
                    <div
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        if (chatActionSheetChat) return;
                        e.stopPropagation();
                        triggerHaptic('light');
                        setProfilePreviewChat(chat);
                      }}
                      className="relative flex-shrink-0 cursor-pointer active:scale-95 transition-transform"
                      role="button"
                      tabIndex={0}
                      aria-label={`Preview ${chat.name}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          setProfilePreviewChat(chat);
                        }
                      }}
                    >
                    <div className="w-10 h-10 bg-zinc-100 flex items-center justify-center border border-black rounded-full text-black overflow-hidden">
                      {(() => {
                        if (chat.isGroup) {
                          return chat.imageUrl ? (
                            <AuthImage src={chat.imageUrl} alt={chat.name} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<Users size={20} />} />
                          ) : (
                            <Users size={20} />
                          );
                        } else {
                          const partner = chat.participants?.find((p: any) => {
                            const pId = p.personId || p.PersonId || p.id || p.Id;
                            return Number(pId) !== Number(currentUserId);
                          });
                          const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                          const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                          const partnerImg = chat.imageUrl || chat.ImageUrl || chat.partnerImageUrl || partner?.profileImageUrl || partner?.ProfileImageUrl || partner?.imageUrl || partner?.ImageUrl || personDetails?.imageUrl || personDetails?.ImageUrl;
                          const partnerName = personDetails?.name || personDetails?.Name || chat.name;
                          return partnerImg ? (
                            <AuthImage src={partnerImg} alt={partnerName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<span className="font-extrabold text-sm">{partnerName.charAt(0).toUpperCase()}</span>} />
                          ) : (
                            <span className="font-extrabold text-sm">{partnerName.charAt(0).toUpperCase()}</span>
                          );
                        }
                      })()}
                    </div>
                    {String(chatActionSheetChat?.id || '') === String(chat.id) && (
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#00A884] border-2 border-white dark:border-zinc-950 flex items-center justify-center text-white shadow-sm"
                      >
                        <Check size={9} strokeWidth={3.5} />
                      </span>
                    )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-start mb-1">
                        <h3 className="font-bold text-zinc-800 text-sm truncate pr-2">
                          {(() => {
                            if (chat.isGroup) {
                              return chat.name;
                            } else {
                              const partner = chat.participants?.find((p: any) => {
                                const pId = p.personId || p.PersonId || p.id || p.Id;
                                return Number(pId) !== Number(currentUserId);
                              });
                              const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                              const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                              return personDetails?.name || personDetails?.Name || chat.name;
                            }
                          })()}
                        </h3>
                        <span className={`text-[10px] shrink-0 ${(chat.unread > 0 && chat.lastMessageSenderId !== currentUserId) ? 'text-green-600 font-bold' : 'text-zinc-400'}`}>
                          {formatLastMessageTime(preview.effectiveSentAt, chat.time)}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        {typingUsers[chat.id] && typingUsers[chat.id].length > 0 ? (
                          <p className="text-xs text-green-600 font-bold truncate pr-2 animate-pulse">
                            {(() => {
                               const recording = typingUsers[chat.id].filter(t => t.action?.includes('recording'));
                               const typing = typingUsers[chat.id].filter(t => !t.action?.includes('recording'));
                               if (recording.length > 0) {
                                  return !chat.isGroup ? <span className="italic">Recording voice note...</span> : `${recording.map(t=>t.name).join(', ')} recording...`;
                               }
                               return !chat.isGroup ? <span className="italic">Typing...</span> : `${typing.map(t=>t.name).join(', ')} typing...`;
                            })()}
                          </p>
                        ) : preview.showCall && preview.callInfo ? (
                          <p className={`text-xs truncate pr-2 flex items-center gap-1.5 ${
                            preview.callInfo.tone === 'missed'
                              ? 'text-rose-500 font-medium'
                              : preview.callInfo.tone === 'ongoing'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-zinc-600 dark:text-zinc-400'
                          }`}>
                            {preview.callInfo.isMissed ? (
                              <PhoneMissed size={13} className="shrink-0" />
                            ) : preview.callInfo.isVideo ? (
                              <Video size={13} className="shrink-0" />
                            ) : (
                              <Phone size={13} className="shrink-0" />
                            )}
                            <span className="truncate">
                              {chat.isGroup && preview.callInfo.callerId > 0 ? (
                                <span className="font-semibold text-zinc-500">{(() => {
                                  if (preview.callInfo.callerId === currentUserId) return "You";
                                  const sender = availablePersons.find(p => (p.id || p.Id) === preview.callInfo!.callerId);
                                  return sender?.name || sender?.Name || `User #${preview.callInfo!.callerId}`;
                                })().split(' ')[0]}: </span>
                              ) : null}
                              {preview.callInfo.label}
                            </span>
                          </p>
                        ) : (
                          <p className="text-xs text-zinc-600 truncate pr-2 dark:text-zinc-400">
                            {chat.isGroup && chat.lastMessageSenderId && chat.lastMessage !== 'No messages yet' ? (
                              <span className="font-semibold text-zinc-500">{(() => {
                                if (chat.lastMessageSenderId === currentUserId) return "You";
                                const sender = availablePersons.find(p => (p.id || p.Id) === chat.lastMessageSenderId);
                                return sender?.name || sender?.Name || `User #${chat.lastMessageSenderId}`;
                              })().split(' ')[0]}: </span>
                            ) : null}
                            {chat.lastMessage}
                          </p>
                        )}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isPinned && (
                            <WhatsAppPinIcon size={14} className="text-zinc-500 dark:text-zinc-400 shrink-0" />
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic('light');
                              const nowPinned = togglePinChat(chat.id);
                              triggerToast(nowPinned ? 'Chat pinned' : 'Chat unpinned');
                            }}
                            className="opacity-0 group-hover/chatrow:opacity-100 focus:opacity-100 p-1 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-opacity cursor-pointer"
                            title={isPinned ? 'Unpin chat' : 'Pin chat'}
                          >
                            <WhatsAppPinIcon size={14} slashed={isPinned} />
                          </button>
                          {chat.unread > 0 && chat.lastMessageSenderId !== currentUserId && (
                            <div className="min-w-5 h-5 px-1 bg-[#25D366] text-white text-[10px] font-bold flex items-center justify-center shrink-0 rounded-full">
                              {chat.unread > 99 ? '99+' : chat.unread}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );});
              })()}
            </div>

            {/* Floating Action Button positioned above the floating BottomNav dock */}
            <div className="absolute bottom-24 right-5 z-40">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  setShowDirectMessage(true);
                }}
                style={{ backgroundColor: chatThemeColor }}
                className="w-14 h-14 rounded-2xl text-white shadow-[0_10px_28px_rgba(0,0,0,0.28)] flex items-center justify-center hover:brightness-105 active:scale-95 transition-all cursor-pointer"
                title="Message User"
                aria-label="Message User"
              >
                <MessageSquarePlus size={24} />
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div 
            key="chatView"
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            style={activeChatBgStyle}
            className="flex flex-col h-full bg-[#EFEAE2] dark:bg-[#0B141A] absolute inset-0 z-20"
          >
            {/* Dynamic Wallpaper Doodle / Image Dim Overlay */}
            {resolvedActiveTheme.showDoodle && (
              <div 
                className="absolute inset-0 z-0 opacity-[0.35] dark:opacity-[0.09] dark:invert pointer-events-none"
                style={{
                  backgroundImage: DOODLE_BG_DATA_URL,
                  backgroundSize: '100px 100px'
                }}
              />
            )}
            {resolvedActiveTheme.wallpaperDim > 0 && (
              <div
                className="absolute inset-0 z-0 bg-black pointer-events-none"
                style={{ opacity: resolvedActiveTheme.wallpaperDim }}
              />
            )}

            {/* Chat Header (40% opacity so chat theme background image shows behind) */}
            <header
              style={{
                backgroundColor: isAppDark ? 'rgba(11, 20, 26, 0.4)' : 'rgba(255, 255, 255, 0.4)',
                borderBottomColor: isAppDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
              }}
              className="chat-theme-header backdrop-blur-md border-b flex items-center p-3 shrink-0 h-16 shadow-sm relative z-[60] justify-between"
            >
              <div className="flex items-center min-w-0 flex-1">
                <button 
                  onClick={() => setActiveChat(null)}
                  className="flex items-center p-2 text-zinc-600 dark:text-zinc-200 hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-all mr-2 shrink-0"
                >
                  <ChevronLeft size={20} />
                </button>
                
                {/* Clickable Header Name and Info container (Groups & Direct Chats) */}
                <div 
                  onClick={() => {
                    triggerHaptic('light');
                    setShowChatInfo(true);
                  }}
                  className="flex items-center min-w-0 rounded-xl p-1 -ml-1 pr-3 transition-all cursor-pointer hover:opacity-80 active:scale-[0.98]"
                  title={activeChat.isGroup ? "Group info" : "Contact info"}
                >
                  <div className="w-10 h-10 bg-zinc-100 border border-black flex items-center justify-center shrink-0 mr-3 rounded-full text-black overflow-hidden relative">
                     {(() => {
                       if (activeChat.isGroup) {
                         return activeChat.imageUrl ? (
                           <AuthImage src={activeChat.imageUrl} alt={activeChat.name} className="w-full h-full object-cover" priority={FilePriority.CHAT_FILE} scope={`chat:${activeChat.id}`} fallback={<Users size={20} />} />
                         ) : (
                           <Users size={20} />
                         );
                       } else {
                         const partner = activeChat.participants?.find((p: any) => {
                           const pId = p.personId || p.PersonId || p.id || p.Id;
                           return Number(pId) !== Number(currentUserId);
                         });
                         const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                         const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                         const partnerImg = activeChat.imageUrl || activeChat.ImageUrl || partner?.profileImageUrl || partner?.ProfileImageUrl || personDetails?.imageUrl || personDetails?.ImageUrl;
                         const partnerName = personDetails?.name || personDetails?.Name || activeChat.name;
                         return partnerImg ? (
                           <AuthImage src={partnerImg} alt={partnerName} className="w-full h-full object-cover" priority={FilePriority.CHAT_FILE} scope={`chat:${activeChat.id}`} fallback={<span className="font-extrabold text-sm">{partnerName.charAt(0).toUpperCase()}</span>} />
                         ) : (
                           <span className="font-extrabold text-sm">{partnerName.charAt(0).toUpperCase()}</span>
                         );
                       }
                     })()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-zinc-900 dark:text-zinc-100 text-sm tracking-wide truncate">
                      {(() => {
                        if (activeChat.isGroup) {
                          return activeChat.name;
                        } else {
                          const partner = activeChat.participants?.find((p: any) => {
                            const pId = p.personId || p.PersonId || p.id || p.Id;
                            return Number(pId) !== Number(currentUserId);
                          });
                          const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                          const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                          return personDetails?.name || personDetails?.Name || activeChat.name;
                        }
                      })()}
                    </h3>
                    {(() => {
                      if (!activeChat.isGroup) {
                        const partner = activeChat.participants?.find((p: any) => {
                          const pId = p.personId || p.PersonId || p.id || p.Id;
                          return Number(pId) !== Number(currentUserId);
                        });
                        const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                        const isOnline = partnerId && (onlineUsers.has(Number(partnerId)) || !!(partner?.isOnline ?? partner?.IsOnline));
                        return (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium tracking-tight truncate">
                            {isOnline ? "Online" : "Offline"}
                          </p>
                        );
                      } else {
                        return (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium tracking-tight truncate max-w-[180px] sm:max-w-[280px]">
                            {activeChat.participants && activeChat.participants.length > 0
                              ? activeChat.participants.map((p: any) => {
                                  const pid = p.personId || p.PersonId || p.id || p.Id;
                                  const cachedPerson = availablePersons.find(ap => (ap.id || ap.Id) === pid);
                                  const nameStr = cachedPerson?.name || cachedPerson?.Name || p.fullName || p.FullName || p.Name || `User #${pid}`;
                                  return nameStr.split(' ')[0];
                                }).filter(Boolean).join(', ')
                              : 'online encryption active'}
                          </p>
                        );
                      }
                    })()}
                  </div>
                </div>
              </div>
              
              <div className="flex items-center gap-1 shrink-0 relative">
                {/* Call buttons */}
                <button
                  onClick={() => handleTriggerStartCall(1)}
                  className="p-2 text-zinc-600 dark:text-zinc-200 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-all flex items-center justify-center cursor-pointer"
                  title="Voice Call"
                >
                  <Phone size={18} />
                </button>
                <button
                  onClick={() => handleTriggerStartCall(2)}
                  className="p-2 text-zinc-600 dark:text-zinc-200 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-all flex items-center justify-center cursor-pointer"
                  title="Video Call"
                >
                  <Video size={18} />
                </button>

                {/* Three-dots Menu (WhatsApp-style) */}
                <div ref={chatHeaderMenuRef} className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setShowChatHeaderMenu((prev) => !prev);
                  }}
                  className={`p-2 rounded-full transition-all cursor-pointer ${showChatHeaderMenu ? 'bg-black/10 dark:bg-white/15 text-zinc-900 dark:text-white' : 'text-zinc-600 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'}`}
                  title="More options"
                  aria-label="More options"
                >
                  <MoreVertical size={20} />
                </button>

                {showChatHeaderMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-[55]"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowChatHeaderMenu(false);
                      }}
                    />
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 top-12 w-48 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-2xl shadow-2xl py-1.5 z-[70] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setShowChatHeaderMenu(false);
                          setThemeEditorTarget({ id: String(activeChat.id), name: activeChat.name });
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Palette size={15} className="text-[#00A884]" />
                        Chat theme
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowChatHeaderMenu(false);
                          const nowPinned = togglePinChat(activeChat.id);
                          triggerToast(nowPinned ? 'Chat pinned' : 'Chat unpinned');
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <WhatsAppPinIcon
                          size={15}
                          slashed={pinnedChatIds.includes(String(activeChat.id))}
                          className="text-zinc-500"
                        />
                        {pinnedChatIds.includes(String(activeChat.id)) ? 'Unpin chat' : 'Pin chat'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowChatHeaderMenu(false);
                          setShowChatInfo(true);
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Info size={15} className="text-zinc-500" />
                        {activeChat.isGroup ? 'Group info' : 'Contact info'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowChatHeaderMenu(false);
                          setIsSearchingMessages((prev) => !prev);
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Search size={15} className="text-zinc-500" />
                        Search messages
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowChatHeaderMenu(false);
                          exportChatHistory();
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Download size={15} className="text-zinc-500" />
                        Export chat
                      </button>
                    </div>
                  </>
                )}
                </div>
              </div>
            </header>

            {/* Slide-down Message Search Bar */}
            {isSearchingMessages && (
              <div className="bg-white dark:bg-[#1c1c1e] border-b border-zinc-200 dark:border-zinc-800 px-4 py-2.5 flex items-center gap-2 animate-fade-in z-20">
                <Search size={16} className="text-zinc-400 shrink-0" />
                <input 
                  type="text"
                  autoComplete="off"
                  placeholder="Search messages..."
                  value={messageSearchQuery}
                  onChange={(e) => setMessageSearchQuery(e.target.value)}
                  className="w-full text-xs bg-transparent focus:outline-none text-zinc-800 dark:text-zinc-200 placeholder-zinc-400"
                  autoFocus
                />
                {messageSearchQuery && (
                  <button 
                    onClick={() => setMessageSearchQuery('')}
                    className="p-1 text-zinc-400 hover:text-zinc-605 rounded-full"
                  >
                    <X size={14} />
                  </button>
                )}
                <button 
                  onClick={() => {
                    setIsSearchingMessages(false);
                    setMessageSearchQuery('');
                  }}
                  className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}

             {/* Sticky/Floating scroll date indicator showing the day of the message being scrolled through */}
            {showDateBadge && activeScrollDate && (
              <div className="absolute top-[72px] left-0 right-0 flex justify-center z-30 pointer-events-none animate-fade-in">
                <span className="bg-white/95 dark:bg-[#182229]/95 text-[#54656F] dark:text-[#8696A0] px-3 py-1 rounded-lg shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] text-[12px] font-medium backdrop-blur-sm">
                  {getPartitionLabel(activeScrollDate)}
                </span>
              </div>
            )}

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-5 py-3 flex flex-col relative z-10" ref={scrollRef} onScroll={handleMessagesScroll}>
              <div className="mt-auto flex flex-col gap-2.5 w-full">
              <div className="flex justify-center mb-4 mt-2 select-none w-full">
                <span className="bg-[#FFEBA5] dark:bg-zinc-800/95 border border-[#F5E095] dark:border-zinc-700 px-3 py-2 rounded-lg shadow-sm font-bold text-[10px] text-zinc-750 dark:text-zinc-300 uppercase tracking-wider flex items-center gap-1.5 bg-opacity-95 dark:bg-opacity-95">
                  <Lock size={11} className="text-amber-600 dark:text-amber-500 shrink-0" />
                  <span>Messages are end-end encrypted</span>
                </span>
              </div>
              
              {isMessagesLoading ? (
                <div className="flex items-center justify-center py-20">
                  <LoaderCircle className="animate-spin text-zinc-500" size={24} />
                </div>
              ) : (
                (() => {
                  // Resolve replyTo references from messages array
                  const getReplySnippet = (m: any): string => {
                    if (!m) return 'Referenced Message';
                    if (m.text && String(m.text).trim()) return String(m.text);
                    if (m.content && String(m.content).trim()) return String(m.content);
                    const firstAtt = (m.attachments || m.Attachments || [])[0];
                    if (m.type === 'image') return '📷 Photo';
                    if (m.type === 'video') return '🎥 Video';
                    if (m.type === 'audio') return '🎤 Voice Message';
                    if (firstAtt?.fileName || firstAtt?.FileName) return `📎 ${firstAtt.fileName || firstAtt.FileName}`;
                    return '📎 Attachment';
                  };

                  const resolved = messages.map(msg => {
                    const replyObj =
                      msg.replyTo ||
                      msg.ReplyTo ||
                      msg.replyMessage ||
                      msg.ReplyMessage ||
                      msg.replyToMessage ||
                      msg.ReplyToMessage;
                    const replyId =
                      msg.replyMessageId ??
                      msg.ReplyMessageId ??
                      msg.replyToMessageId ??
                      msg.ReplyToMessageId ??
                      replyObj?.id ??
                      replyObj?.Id;
                    const hasReply = (replyId !== undefined && replyId !== null && replyId !== 0 && replyId !== '0' && replyId !== 'null' && replyId !== 'undefined') || Boolean(replyObj);
                    
                    if (hasReply) {
                      const finalReplyId = replyId ? String(replyId) : '0';
                      const refMsg = messages.find(m => String(m.id) === finalReplyId);
                      
                      const replyMeta = refMsg
                        ? buildReplyPreview(refMsg, refMsg.isMe ? 'You' : refMsg.senderName, finalReplyId)
                        : buildReplyPreview(replyObj, replyObj?.senderName || replyObj?.SenderName, finalReplyId);
                      
                      return {
                        ...msg,
                        itemType: 'message' as const,
                        replyTo: replyMeta
                      };
                    }
                    return {
                      ...msg,
                      itemType: 'message' as const,
                    };
                  });

                  // Match call logs belonging to the current chat and convert them into inline timeline items
                  const activePartnerObj = activeChat && !activeChat.isGroup
                    ? activeChat.participants?.find((p: any) => Number(p.personId || p.PersonId || p.id || p.Id) !== Number(currentUserId))
                    : null;
                  const activePartnerId = activePartnerObj
                    ? Number(activePartnerObj.personId || activePartnerObj.PersonId || activePartnerObj.id || activePartnerObj.Id)
                    : Number(activeChat?.personId || activeChat?.PartnerId || activeChat?.partnerId || 0);

                  const seenCallIds = new Set<string>();
                  const chatCallItems = (callLogs || [])
                    .filter((log: any) => {
                      if (!log || !activeChat) return false;
                      const callIdStr = String(log.id || log.Id || log.callId || log.CallId || '');
                      if (callIdStr && seenCallIds.has(callIdStr)) return false;

                      const logChatId = log.chatId ?? log.ChatId;
                      let matches = false;
                      if (logChatId !== undefined && logChatId !== null && String(logChatId) !== '0' && String(logChatId) === String(activeChat.id)) {
                        matches = true;
                      } else if (!activeChat.isGroup && !log.isGroup && activePartnerId > 0) {
                        const callerId = Number(log.callerPersonId || log.CallerPersonId || 0);
                        const hasPartnerParticipant = Array.isArray(log.participants) && log.participants.some(
                          (p: any) => Number(p.personId || p.PersonId || p.id || p.Id) === activePartnerId
                        );
                        if (callerId === activePartnerId || hasPartnerParticipant) {
                          matches = true;
                        }
                      }
                      if (matches && callIdStr) {
                        seenCallIds.add(callIdStr);
                      }
                      return matches;
                    })
                    .map((log: any, idx: number) => {
                      const callerId = Number(log.callerPersonId || log.CallerPersonId || 0);
                      const isMe = callerId > 0 ? callerId === Number(currentUserId) : !(log.isIncoming || log.IsIncoming);
                      const isIncoming = !isMe;
                      const isVideo = log.type === 2 || log.Type === 2;
                      const isEnded = log.status === 3 || log.status === 'Ended' || Boolean(log.endedAt || log.EndedAt);
                      const isMissed = log.isMissed || log.IsMissed || log.status === 4 || log.status === 'Missed' || log.status === 5 || log.status === 'Rejected';
                      const isOngoing = !isEnded && !isMissed && (log.status === 0 || log.status === 1 || log.status === 2 || log.status === 'Initiated' || log.status === 'Ringing' || log.status === 'Connected');
                      const sentAt = log.startedAt || log.StartedAt || log.endedAt || log.EndedAt || new Date().toISOString();
                      const parsedDate = parseServerDate(sentAt);
                      const timeStr = !isNaN(parsedDate.getTime())
                        ? parsedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : '';

                      let callTitle = isVideo ? 'Video call' : 'Voice call';
                      if (log.status === 4 || log.status === 'Missed') {
                        callTitle = isMe ? (isVideo ? 'No answer' : 'No answer') : (isVideo ? 'Missed video call' : 'Missed voice call');
                      } else if (log.status === 5 || log.status === 'Rejected') {
                        callTitle = isVideo ? 'Declined video call' : 'Declined voice call';
                      } else if (isOngoing) {
                        callTitle = log.status === 2 || log.status === 'Connected'
                          ? (isVideo ? 'Ongoing video call' : 'Ongoing voice call')
                          : (isVideo ? 'Ringing video call' : 'Ringing voice call');
                      }

                      const callCaller = availablePersons.find((ap: any) => Number(ap.id || ap.Id) === callerId);
                      const callerName = isMe ? 'You' : (callCaller?.name || callCaller?.Name || activeChat.name);
                      const myPerson = availablePersons.find((ap: any) => Number(ap.id || ap.Id) === Number(currentUserId));
                      const myImg = myPerson?.imageUrl || myPerson?.ImageUrl || myPerson?.profileImageUrl || myPerson?.ProfileImageUrl || localStorage.getItem('profile_image_url') || '';
                      const partnerImg = activeChat.imageUrl || activeChat.ImageUrl || activeChat.partnerImageUrl || callCaller?.imageUrl || callCaller?.ImageUrl || callCaller?.profileImageUrl || callCaller?.ProfileImageUrl || '';
                      const callerImg = isMe ? myImg : (callCaller?.imageUrl || callCaller?.ImageUrl || callCaller?.profileImageUrl || callCaller?.ProfileImageUrl || partnerImg);

                      return {
                        id: `call-${log.id || log.Id || log.callId || log.CallId || idx}`,
                        itemType: 'call_log' as const,
                        log,
                        isMe,
                        isIncoming,
                        isVideo,
                        isEnded,
                        isMissed,
                        isOngoing,
                        sentAt,
                        time: timeStr,
                        callTitle,
                        senderName: callerName,
                        senderPersonId: callerId,
                        senderImageUrl: callerImg,
                        text: `${callTitle} ${callerName} ${formatCallDuration(log.duration || 0)}`,
                      };
                    });

                  const sorted = [...resolved, ...chatCallItems].sort((a, b) => {
                    const dateA = parseServerDate(a.sentAt || a.SentAt || 0).getTime();
                    const dateB = parseServerDate(b.sentAt || b.SentAt || 0).getTime();
                    if (dateA !== dateB) return dateA - dateB;
                    const senderIdA = Number(a.senderPersonId || a.SenderPersonId || (a.isMe ? currentUserId : 0));
                    const senderIdB = Number(b.senderPersonId || b.SenderPersonId || (b.isMe ? currentUserId : 0));
                    return senderIdA - senderIdB;
                  });

                  const filtered = messageSearchQuery.trim()
                    ? sorted.filter((m: any) => m.text?.toLowerCase().includes(messageSearchQuery.toLowerCase()))
                    : sorted;

                  if (messageSearchQuery.trim() && filtered.length === 0) {
                    return (
                      <div className="flex flex-col items-center justify-center py-20 text-zinc-400">
                        <Search size={32} className="text-zinc-300 dark:text-zinc-700 mb-2 animate-bounce" />
                        <p className="text-xs font-semibold">No messages found matching "{messageSearchQuery}"</p>
                      </div>
                    );
                  }

                  const myParticipant = activeChat ? (activeChat.participants || []).find(
                    (p: any) => Number(p.personId || p.PersonId || p.id || p.Id) === Number(currentUserId)
                  ) : null;
                  const myReadAt = myParticipant ? (myParticipant.lastReadAt || myParticipant.LastReadAt) : null;
                  
                  let firstUnreadId: string | null = null;
                  if (myReadAt && !messageSearchQuery.trim()) {
                    const myReadTime = parseServerDate(myReadAt).getTime();
                    const firstUnread = sorted.find((m: any) => {
                      if (m.itemType !== 'message' || m.isMe) return false;
                      const sentTime = parseServerDate(m.sentAt || m.SentAt || 0).getTime();
                      return sentTime > myReadTime;
                    });
                    if (firstUnread) {
                      firstUnreadId = String(firstUnread.id);
                    }
                  }

                  let lastDateStr = '';
                  return filtered.map((item: any, msgIdx: number) => {
                    const msgDate = parseServerDate(item.sentAt);
                    const msgDateStr = msgDate.toDateString();
                    const showDivider = msgDateStr !== lastDateStr;
                    lastDateStr = msgDateStr;

                    if (item.itemType === 'call_log') {
                      const { log, isMe, isIncoming, isVideo, isEnded, isMissed, isOngoing, callTitle, time } = item;
                      const durationSecs = Number(log.duration || 0);
                      const hasDuration = durationSecs > 0;
                      let subLabel = isIncoming ? 'Incoming' : 'Outgoing';
                      if (isOngoing) {
                        subLabel = log.status === 2 || log.status === 'Connected' ? 'Tap to join' : 'Calling...';
                      } else if (log.status === 5 || log.status === 'Rejected') {
                        subLabel = 'Declined';
                      } else if (isMissed) {
                        subLabel = isMe ? 'Unanswered' : 'Tap to call back';
                      } else if (hasDuration) {
                        subLabel = formatCallDuration(durationSecs);
                      } else {
                        subLabel = isIncoming ? 'Answered' : 'Ended';
                      }

                      return (
                        <React.Fragment key={item.id || `call-msg-idx-${msgIdx}`}>
                          {showDivider && (
                            <div className="flex justify-center my-2.5 select-none w-full">
                              <span className="bg-white/95 dark:bg-[#182229]/95 text-[#54656F] dark:text-[#8696A0] px-3 py-1 rounded-lg shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] text-[12px] font-medium">
                                {getPartitionLabel(msgDateStr)}
                              </span>
                            </div>
                          )}

                          <div className={`flex items-center w-full px-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                            <button
                              type="button"
                              onClick={() => {
                                if (isOngoing && !isEnded && !isMissed) {
                                  joinCallFromLog(log);
                                } else {
                                  handleTriggerStartCall(isVideo ? 2 : 1, activeChat);
                                }
                              }}
                              style={
                                isMe
                                  ? { backgroundColor: sentBubbleBg, color: sentBubbleText }
                                  : hasCustomReceivedBg
                                  ? { backgroundColor: receivedBubbleBg, borderColor: 'rgba(0,0,0,0.08)', color: receivedBubbleText }
                                  : undefined
                              }
                              className={`px-3 py-2.5 rounded-2xl shadow-[0_1px_1.5px_rgba(0,0,0,0.08)] max-w-[82%] sm:max-w-[75%] min-w-[200px] text-left relative transition-transform active:scale-[0.99] cursor-pointer ${
                                isMe
                                  ? `border-0 ${sentBubbleIsLight ? 'text-[#111B21]' : 'text-white'}`
                                  : hasCustomReceivedBg
                                  ? `border ${receivedBubbleIsLight ? 'text-[#111B21]' : 'text-white'}`
                                  : 'border bg-[#FFFFFF] border-black/[0.06] dark:bg-[#202C33] dark:border-white/[0.06] text-[#111B21] dark:text-[#E9EDEF]'
                              }`}
                            >
                              {/* User image next to their name in the call card */}
                              <div className="flex items-center gap-1.5 mb-1.5 min-w-0">
                                <div className="w-4.5 h-4.5 rounded-full overflow-hidden border border-black/10 dark:border-white/15 shrink-0 bg-zinc-200 dark:bg-zinc-700 flex items-center justify-center text-[9px] font-bold">
                                  {item.senderImageUrl ? (
                                    <AuthImage
                                      src={item.senderImageUrl}
                                      alt={item.senderName}
                                      className="w-full h-full object-cover"
                                      priority={FilePriority.LOW}
                                      fallback={<span>{item.senderName.charAt(0).toUpperCase()}</span>}
                                    />
                                  ) : (
                                    <span>{item.senderName.charAt(0).toUpperCase()}</span>
                                  )}
                                </div>
                                <p className={`text-[11px] font-bold leading-tight truncate ${
                                  isMe
                                    ? (sentBubbleIsLight ? 'text-[#111B21]/90' : 'text-white/95')
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}>
                                  {item.senderName}
                                </p>
                              </div>
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                    isMissed
                                      ? isMe
                                        ? 'bg-rose-500/30 text-rose-100'
                                        : 'bg-rose-50 dark:bg-rose-950/60 text-rose-500'
                                      : isOngoing
                                      ? isMe
                                        ? 'bg-white/25 text-white'
                                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                                      : isMe
                                      ? 'bg-white/15 text-white'
                                      : 'bg-zinc-100 dark:bg-white/10 text-zinc-700 dark:text-zinc-200'
                                  }`}
                                >
                                  {isOngoing ? (
                                    <PhoneCall size={18} />
                                  ) : isVideo ? (
                                    <Video size={18} />
                                  ) : (
                                    <Phone size={18} />
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className={`text-[13.5px] font-semibold leading-snug truncate ${isMe ? 'text-white' : 'text-[#111B21] dark:text-[#E9EDEF]'}`}>
                                    {callTitle}
                                  </p>
                                  <div className={`flex items-center gap-1 text-[11.5px] mt-0.5 ${isMe ? 'text-white/80' : 'text-[#54656F] dark:text-[#8696A0]'}`}>
                                    {isIncoming ? (
                                      <ArrowDownLeft size={12} className={isMissed ? (isMe ? 'text-rose-200' : 'text-rose-500') : (isMe ? 'text-white/90' : 'text-emerald-500')} />
                                    ) : (
                                      <ArrowUpRight size={12} className={isMissed ? (isMe ? 'text-rose-200' : 'text-rose-500') : (isMe ? 'text-white/80' : 'text-zinc-400')} />
                                    )}
                                    <span className="truncate">{subLabel}</span>
                                  </div>
                                </div>
                                {isOngoing && !isEnded && !isMissed && (
                                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                                    isMe ? 'bg-white text-zinc-900' : 'bg-emerald-600 text-white'
                                  }`}>
                                    Join
                                  </span>
                                )}
                              </div>

                              {activeChat.isGroup && log.participants && log.participants.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-2">
                                  {log.participants.slice(0, 4).map((p: any, pIdx: number) => {
                                    const pId = p.personId || p.PersonId || p.id || p.Id;
                                    const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(pId));
                                    const pName = Number(pId) === Number(currentUserId) ? 'You' : (personDetails?.name || personDetails?.Name || `User ${pId}`).split(' ')[0];
                                    return (
                                      <span
                                        key={pId || pIdx}
                                        className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded ${
                                          isMe ? 'bg-white/15 text-white/90' : 'bg-zinc-100 dark:bg-white/10 text-zinc-600 dark:text-zinc-300'
                                        }`}
                                      >
                                        {pName}
                                      </span>
                                    );
                                  })}
                                  {log.participants.length > 4 && (
                                    <span className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded ${isMe ? 'bg-white/15 text-white/90' : 'bg-zinc-100 dark:bg-white/10 text-zinc-600 dark:text-zinc-300'}`}>
                                      +{log.participants.length - 4}
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className={`flex items-center justify-end gap-1 mt-1 select-none ${isMe ? 'text-white/80' : 'text-[#667781] dark:text-[#8696A0]'}`}>
                                <p className="text-[10px] leading-none font-medium tabular-nums shrink-0 whitespace-nowrap">{time}</p>
                              </div>
                            </button>
                          </div>
                        </React.Fragment>
                      );
                    }

                    const msg = item;
                    const prevTimelineItem = msgIdx > 0 ? filtered[msgIdx - 1] : null;
                    const prevSenderId =
                      prevTimelineItem && prevTimelineItem.itemType === 'message'
                        ? Number(prevTimelineItem.senderPersonId ?? prevTimelineItem.SenderPersonId ?? (prevTimelineItem.isMe ? currentUserId : -1))
                        : -999;
                    const currSenderId = Number(msg.senderPersonId ?? msg.SenderPersonId ?? (msg.isMe ? currentUserId : -2));
                    const isFirstInGroup =
                      !prevTimelineItem ||
                      prevTimelineItem.itemType !== 'message' ||
                      showDivider ||
                      Boolean(prevTimelineItem.isMe) !== Boolean(msg.isMe) ||
                      (Boolean(activeChat.isGroup) && !msg.isMe && prevSenderId !== currSenderId);

                    const showUnreadBanner = firstUnreadId && String(msg.id) === firstUnreadId;
                    const chatScope = activeChat?.id ? `chat:${activeChat.id}` : undefined;
                    const isMsgHighlighted = highlightedMessageId === String(msg.id);
                    const msgBubbleIsLight = isMsgHighlighted
                      ? !isAppDark
                      : msg.isMe
                      ? sentBubbleIsLight
                      : receivedBubbleIsLight;
                    const msgBubbleTextColor = isMsgHighlighted
                      ? isAppDark
                        ? '#E9EDEF'
                        : '#111B21'
                      : msg.isMe
                      ? sentBubbleText
                      : receivedBubbleText;
                    const msgBubbleMutedColor = msgBubbleIsLight
                      ? 'rgba(17, 27, 33, 0.62)'
                      : 'rgba(255, 255, 255, 0.78)';

                    const isOnlyImageMedia =
                      !msg.text &&
                      !msg.replyTo &&
                      editingMessageId !== msg.id &&
                      !(activeChat.isGroup && !msg.isMe) &&
                      (
                        (msg.type === 'image' && Boolean(msg.mediaUrl) && (!msg.attachments || msg.attachments.length === 0)) ||
                        (Array.isArray(msg.attachments) &&
                          msg.attachments.length > 0 &&
                          msg.attachments.every((att: any) => {
                            const n = String(att.fileName || att.FileName || '').toLowerCase();
                            const c = String(att.contentType || att.ContentType || '').toLowerCase();
                            const t = att.type !== undefined ? att.type : att.Type;
                            return c.includes('image') || t === MessageType.Image || t === 'Image' || t === 1 || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/.test(n);
                          }))
                      );
                    const isSingleVideoOnly =
                      !msg.text &&
                      !msg.replyTo &&
                      editingMessageId !== msg.id &&
                      !(activeChat.isGroup && !msg.isMe) &&
                      msg.type === 'video' &&
                      Boolean(msg.mediaUrl);
                    const hasEdgeMedia = isOnlyImageMedia || isSingleVideoOnly;
                    const hasRichLinkPreview =
                      editingMessageId !== msg.id &&
                      msg.type === 'text' &&
                      (!msg.attachments || msg.attachments.length === 0) &&
                      Boolean(extractFirstUrl(msg.text));
                    const isCompactInlineText =
                      editingMessageId !== msg.id &&
                      !hasEdgeMedia &&
                      !hasRichLinkPreview &&
                      msg.type !== 'audio' &&
                      (!msg.attachments || msg.attachments.length === 0) &&
                      Boolean(msg.text);

                    const bubbleBgColor = isMsgHighlighted
                      ? undefined
                      : msg.isMe
                      ? sentBubbleBg
                      : hasCustomReceivedBg
                      ? receivedBubbleBg
                      : isAppDark
                      ? '#202C33'
                      : '#FFFFFF';

                    const cornerRadiusClass = 'rounded-2xl';

                    const renderTickIcon = (forceWhite = false) =>
                      msg.isMe && (
                        msg.pending ? (
                          <Clock size={11} className={`${forceWhite ? 'text-white/90' : ''} opacity-75 animate-pulse shrink-0`} />
                        ) : msg.status === 'failed' ? (
                          <AlertCircle size={12} className="text-red-500 shrink-0" />
                        ) : (
                          <CheckCheck
                            size={13}
                            className={`${forceWhite && getMessageTickColor(msg, false).includes('white') ? 'text-white/90' : getMessageTickColor(msg, forceWhite ? false : msgBubbleIsLight)} shrink-0`}
                          />
                        )
                      );

                    return (
                      <React.Fragment key={msg.id ? `msg-${msg.id}` : `msg-idx-${msgIdx}`}>
                        {showDivider && (
                          <div className="flex justify-center my-2.5 select-none w-full">
                            <span className="bg-white/95 dark:bg-[#182229]/95 text-[#54656F] dark:text-[#8696A0] px-3 py-1 rounded-lg shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] text-[12px] font-medium">
                              {getPartitionLabel(msgDateStr)}
                            </span>
                          </div>
                        )}

                        {showUnreadBanner && (
                          <div className="flex justify-center my-4 select-none animate-fade-in w-full">
                            <span className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-4 py-1.5 text-red-600 dark:text-red-400 text-[10px] font-bold rounded shadow-sm uppercase tracking-wider flex items-center gap-1.5">
                              Unread Messages
                            </span>
                          </div>
                        )}

                        <div
                          className={`group/msgrow flex items-center gap-2 w-full px-1 rounded-xl transition-colors duration-500 ${
                            isFirstInGroup ? 'mt-2.5' : 'mt-[3px]'
                          } ${
                            isMsgHighlighted
                              ? 'bg-[#00A884]/20 dark:bg-[#00A884]/25 py-1.5'
                              : ''
                          } ${msg.isMe ? 'justify-end' : 'justify-start'}`}
                        >
                          {msg.isMe && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('light');
                                setReplyTo(buildReplyPreview(msg, 'You'));
                                setTimeout(() => messageInputRef.current?.focus(), 60);
                              }}
                              className="opacity-0 group-hover/msgrow:opacity-100 focus:opacity-100 p-1.5 rounded-full bg-white/85 dark:bg-zinc-800/85 text-zinc-500 hover:text-emerald-600 dark:text-zinc-400 dark:hover:text-emerald-400 shadow-sm border border-zinc-200/70 dark:border-zinc-700/70 transition-opacity shrink-0 cursor-pointer"
                              title="Reply to message"
                            >
                              <Reply size={13} />
                            </button>
                          )}
                          <div 
                            id={`msg-${msg.id}`}
                            onMouseDown={(e) => handleMessagePressStart(e, msg.id)}
                            onMouseUp={() => handleMessagePressEnd(msg.id)}
                            onMouseLeave={() => handleMessagePressEnd(msg.id)}
                            onMouseMove={(e) => handleMessageMove(e, msg.id)}
                            onTouchStart={(e) => handleMessagePressStart(e, msg.id)}
                            onTouchEnd={() => handleMessagePressEnd(msg.id)}
                            onTouchMove={(e) => handleMessageMove(e, msg.id)}
                            onTouchCancel={() => handleMessagePressEnd(msg.id)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setPressedMessageRect(rect);
                              setOverlayMessageId(msg.id);
                            }}
                            style={{
                              transform: swipingMessageId === String(msg.id) ? `translateX(${swipeOffset}px)` : 'none',
                              transition: swipingMessageId === String(msg.id) ? 'none' : 'transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
                              ...(isMsgHighlighted
                                ? {}
                                : msg.isMe
                                ? { backgroundColor: sentBubbleBg, color: sentBubbleText }
                                : hasCustomReceivedBg
                                ? { backgroundColor: receivedBubbleBg, borderColor: 'rgba(0,0,0,0.08)', color: receivedBubbleText }
                                : {})
                            }}
                            className={`${
                              hasEdgeMedia
                                ? 'p-[3px]'
                                : hasRichLinkPreview
                                ? 'p-[3px]'
                                : 'px-3 py-1.5'
                            } ${cornerRadiusClass} shadow-[0_1px_1.5px_rgba(0,0,0,0.08)] max-w-[82%] sm:max-w-[75%] min-w-[72px] inline-block relative cursor-pointer select-none transition-all duration-500 active:scale-[0.99] ${
                              isMsgHighlighted
                                ? 'border bg-[#D9FDD3] dark:bg-[#025144] border-[#00A884]/55 text-[#111B21] dark:text-[#E9EDEF] ring-2 ring-[#00A884]/40 shadow-md'
                                : msg.isMe
                                ? `border-0 ${sentBubbleIsLight ? 'text-[#111B21]' : 'text-white'}`
                                : hasCustomReceivedBg
                                ? `border ${receivedBubbleIsLight ? 'text-[#111B21]' : 'text-white'}`
                                : 'border bg-[#FFFFFF] border-black/[0.06] dark:bg-[#202C33] dark:border-white/[0.06] text-[#111B21] dark:text-[#E9EDEF]'
                            }`}
                          >
                            {!msg.isMe && activeChat.isGroup && (
                              <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-1 leading-tight">{msg.senderName}</p>
                            )}

                            {msg.replyTo && (
                              <div 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleReplyClick(String(msg.replyTo!.id));
                                }}
                                className={`mb-1.5 px-2.5 py-1.5 border-l-[3px] rounded-lg text-xs cursor-pointer transition-colors select-none ${
                                  hasRichLinkPreview ? 'mx-1 mt-1' : ''
                                } ${
                                  msg.isMe && !isMsgHighlighted
                                    ? sentBubbleIsLight
                                      ? 'bg-black/[0.06] hover:bg-black/[0.1] border-[#111B21]/35 text-[#111B21]'
                                      : 'bg-black/15 hover:bg-black/25 border-white/75 text-white'
                                    : !msg.isMe && hasCustomReceivedBg && !isMsgHighlighted
                                    ? receivedBubbleIsLight
                                      ? 'bg-black/[0.06] hover:bg-black/[0.1] border-[#111B21]/35 text-[#111B21]'
                                      : 'bg-black/15 hover:bg-black/25 border-white/75 text-white'
                                    : isMsgHighlighted
                                    ? 'bg-black/[0.06] hover:bg-black/[0.1] dark:bg-black/20 dark:hover:bg-black/30 border-[#111B21]/35 dark:border-white/60 text-[#111B21] dark:text-[#E9EDEF]'
                                    : 'bg-[#F0F2F5] hover:bg-[#E4E6EB] dark:bg-[#182229] dark:hover:bg-[#1D2830] border-[#54656F]/45 dark:border-[#8696A0]/55 text-[#111B21] dark:text-[#E9EDEF]'
                                }`}
                                title="Click to jump to referenced message"
                              >
                                {renderReplyPreviewBody(
                                  msg.replyTo,
                                  isMsgHighlighted ? 'incoming' : (msg.isMe ? 'outgoing' : 'incoming'),
                                  chatScope,
                                  msg.isMe
                                    ? sentBubbleIsLight
                                    : hasCustomReceivedBg
                                    ? receivedBubbleIsLight
                                    : false,
                                  !isMsgHighlighted && (msg.isMe || hasCustomReceivedBg)
                                )}
                              </div>
                            )}

                            {editingMessageId === msg.id ? (
                              <div className="flex flex-col gap-2 min-w-[200px]">
                                <input 
                                  type="text" 
                                  autoComplete="off"
                                  value={editingText} 
                                  onChange={(e) => setEditingText(e.target.value)} 
                                  className="w-full text-xs p-1.5 border border-zinc-300 dark:border-zinc-700 rounded-md focus:outline-none focus:border-emerald-500 text-zinc-900 dark:text-white bg-white dark:bg-zinc-900 font-medium"
                                  autoFocus
                                />
                                <div className="flex gap-2 justify-end">
                                  <button onClick={() => setEditingMessageId(null)} style={{ color: msgBubbleMutedColor }} className="text-[11px] font-medium hover:underline">Cancel</button>
                                  <button onClick={handleSaveEdit} style={{ color: msgBubbleTextColor }} className="text-[11px] font-bold hover:underline">Save</button>
                                </div>
                              </div>
                            ) : (
                              <>
                                {msg.attachments && msg.attachments.length > 0 ? (
                                  <div className="flex flex-col gap-1 max-w-sm relative">
                                    {renderMsgAttachments(msg)}
                                    {msg.text ? (
                                      <p
                                        style={{ color: msgBubbleTextColor, fontSize: `${msgFontSize}px`, fontWeight: msgFontWeight }}
                                        className="leading-[1.4] px-1 pt-0.5 break-words whitespace-pre-wrap"
                                      >
                                        {renderMessageTextWithLinks(msg.text, msgBubbleIsLight)}
                                      </p>
                                    ) : isOnlyImageMedia ? (
                                      <div className="pointer-events-none absolute bottom-0 inset-x-0 h-11 rounded-b-[13px] bg-gradient-to-t from-black/60 via-black/25 to-transparent flex items-end justify-end gap-1 px-2.5 pb-1.5 select-none">
                                        <p className="text-[10.5px] leading-none font-medium text-white drop-shadow tabular-nums shrink-0 whitespace-nowrap">{msg.time}</p>
                                        {renderTickIcon(true)}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : msg.type === 'image' && msg.mediaUrl ? (
                                  <div className="flex flex-col max-w-sm relative overflow-hidden rounded-[13px]">
                                    <AuthImage
                                      src={msg.mediaUrl}
                                      priority={FilePriority.CHAT_IMAGE}
                                      scope={chatScope}
                                      alt="Image"
                                      className="rounded-[13px] max-h-72 object-cover w-full cursor-pointer min-w-[180px]"
                                      onClick={() => handleOpenMediaPreview([{ isImg: true, filePath: msg.mediaUrl }], 0)}
                                    />
                                    {msg.text ? (
                                      <p
                                        style={{ color: msgBubbleTextColor, fontSize: `${msgFontSize}px`, fontWeight: msgFontWeight }}
                                        className="leading-[1.4] px-2 pt-1.5 pb-0.5 break-words whitespace-pre-wrap"
                                      >
                                        {renderMessageTextWithLinks(msg.text, msgBubbleIsLight)}
                                      </p>
                                    ) : (
                                      <div className="pointer-events-none absolute bottom-0 inset-x-0 h-11 rounded-b-[13px] bg-gradient-to-t from-black/60 via-black/25 to-transparent flex items-end justify-end gap-1 px-2.5 pb-1.5 select-none">
                                        <p className="text-[10.5px] leading-none font-medium text-white drop-shadow tabular-nums shrink-0 whitespace-nowrap">{msg.time}</p>
                                        {renderTickIcon(true)}
                                      </div>
                                    )}
                                  </div>
                                ) : msg.type === 'video' && msg.mediaUrl ? (
                                  <div className="flex flex-col max-w-sm relative overflow-hidden rounded-[13px]">
                                    <div
                                      onClick={(e) => e.stopPropagation()}
                                      className="relative overflow-hidden rounded-[13px] border border-black/10 bg-black max-w-full group/vid"
                                    >
                                      <WhatsAppVideoPlayer
                                        src={msg.mediaUrl}
                                        priority={FilePriority.CHAT_AUDIO_VIDEO}
                                        scope={chatScope}
                                        compact
                                        className="rounded-[13px]"
                                      />
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onPointerUp={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenMediaPreview([{ isVid: true, filePath: msg.mediaUrl }], 0);
                                        }}
                                        className="absolute top-2 right-2 z-30 p-1.5 rounded-lg bg-black/55 hover:bg-black/80 text-white opacity-85 sm:opacity-0 sm:group-hover/vid:opacity-100 transition-opacity cursor-pointer shadow-sm"
                                        title="Open preview"
                                        aria-label="Open video preview"
                                      >
                                        <Maximize2 size={13} />
                                      </button>
                                    </div>
                                    {msg.text ? (
                                      <p
                                        style={{ color: msgBubbleTextColor, fontSize: `${msgFontSize}px`, fontWeight: msgFontWeight }}
                                        className="leading-[1.4] px-2 pt-1.5 pb-0.5 break-words whitespace-pre-wrap"
                                      >
                                        {renderMessageTextWithLinks(msg.text, msgBubbleIsLight)}
                                      </p>
                                    ) : (
                                      <div className="pointer-events-none absolute bottom-0 inset-x-0 h-11 rounded-b-[13px] bg-gradient-to-t from-black/60 via-black/25 to-transparent flex items-end justify-end gap-1 px-2.5 pb-1.5 select-none">
                                        <p className="text-[10.5px] leading-none font-medium text-white drop-shadow tabular-nums shrink-0 whitespace-nowrap">{msg.time}</p>
                                        {renderTickIcon(true)}
                                      </div>
                                    )}
                                  </div>
                                ) : msg.type === 'audio' ? (
                                  (() => {
                                    const { avatarUrl: senderAvatar, initials } = resolveVoiceSenderInfo(msg);
                                    return (
                                      <VoicePlayer
                                        mediaUrl={msg.mediaUrl}
                                        duration={msg.duration}
                                        scope={chatScope}
                                        isMe={msg.isMe}
                                        isLightBg={msgBubbleIsLight}
                                        avatarUrl={senderAvatar}
                                        senderInitials={initials}
                                        playedKey={`vn:${msg.id}:${msg.mediaUrl || ''}`}
                                      />
                                    );
                                  })()
                                ) : (
                                  msg.text && (() => {
                                    const allLinks = extractAllUrls(msg.text);
                                    if (allLinks.length > 0) {
                                      const onlyLinks = isOnlyLinksText(msg.text);
                                      return (
                                        <div className="relative flex flex-col overflow-hidden rounded-[13px]">
                                          <div className="flex flex-col gap-1">
                                            {allLinks.map((linkUrl, linkIdx) => (
                                              <div key={`${linkUrl}-${linkIdx}`}>
                                                <LinkPreviewCard
                                                  url={linkUrl}
                                                  isLightBg={msgBubbleIsLight}
                                                  flushTop={linkIdx === 0}
                                                />
                                              </div>
                                            ))}
                                          </div>
                                          {onlyLinks ? (
                                            <div className="flex items-center justify-end gap-1 px-2.5 py-1 select-none shrink-0 pointer-events-none" style={{ color: msgBubbleMutedColor }}>
                                              <p className="text-[10.5px] leading-none font-medium tabular-nums shrink-0 whitespace-nowrap">{msg.time}</p>
                                              {renderTickIcon(false)}
                                            </div>
                                          ) : (
                                            <div className="relative px-2.5 pt-1.5 pb-1">
                                              <p
                                                style={{ color: msgBubbleTextColor, fontSize: `${msgFontSize}px`, fontWeight: msgFontWeight }}
                                                className="leading-[1.38] break-words whitespace-pre-wrap"
                                              >
                                                {renderMessageTextWithLinks(msg.text, msgBubbleIsLight)}
                                                <span
                                                  className={`inline-block align-bottom ${msg.isMe ? 'w-[70px]' : 'w-[54px]'} h-[1em] pointer-events-none select-none`}
                                                  aria-hidden="true"
                                                />
                                              </p>
                                              <div
                                                style={{ color: msgBubbleMutedColor }}
                                                className="absolute bottom-[4px] right-[10px] flex items-center gap-1 select-none shrink-0 pointer-events-none"
                                              >
                                                <p className="text-[10.5px] leading-none font-medium tabular-nums shrink-0 whitespace-nowrap">{msg.time}</p>
                                                {renderTickIcon(false)}
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    }
                                    return (
                                      <div className="relative">
                                        <p
                                          style={{ color: msgBubbleTextColor, fontSize: `${msgFontSize}px`, fontWeight: msgFontWeight }}
                                          className="leading-[1.38] break-words whitespace-pre-wrap"
                                        >
                                          {renderMessageTextWithLinks(msg.text, msgBubbleIsLight)}
                                          <span
                                            className={`inline-block align-bottom ${msg.isMe ? 'w-[70px]' : 'w-[54px]'} h-[1em] pointer-events-none select-none`}
                                            aria-hidden="true"
                                          />
                                        </p>
                                        <div
                                          style={{ color: msgBubbleMutedColor }}
                                          className="absolute bottom-[1px] right-0 flex items-center gap-1 select-none shrink-0 pointer-events-none"
                                        >
                                          <p className="text-[10.5px] leading-none font-medium tabular-nums shrink-0 whitespace-nowrap">{msg.time}</p>
                                          {renderTickIcon(false)}
                                        </div>
                                      </div>
                                    );
                                  })()
                                )}
                              </>
                            )}

                            {!hasEdgeMedia && !hasRichLinkPreview && !isCompactInlineText && (
                              <div style={{ color: msgBubbleMutedColor }} className="flex items-center justify-end gap-1 mt-0.5 select-none">
                                <p className="text-[10px] leading-none font-medium tabular-nums shrink-0 whitespace-nowrap">{msg.time}</p>
                                {renderTickIcon(false)}
                              </div>
                            )}
                          </div>
                          {!msg.isMe && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('light');
                                setReplyTo(buildReplyPreview(msg, msg.senderName));
                                setTimeout(() => messageInputRef.current?.focus(), 60);
                              }}
                              className="opacity-0 group-hover/msgrow:opacity-100 focus:opacity-100 p-1.5 rounded-full bg-white/85 dark:bg-zinc-800/85 text-zinc-500 hover:text-emerald-600 dark:text-zinc-400 dark:hover:text-emerald-400 shadow-sm border border-zinc-200/70 dark:border-zinc-700/70 transition-opacity shrink-0 cursor-pointer"
                              title="Reply to message"
                            >
                              <Reply size={13} />
                            </button>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  });
        })()
      )}
              
              {/* Typing Indicator Animation */}
              {activeChat && typingUsers[activeChat.id] && typingUsers[activeChat.id].length > 0 && (
                <div className="flex justify-start mb-4 px-1 animate-fade-in">
                  <div className="relative">
                    <div className="bg-[#FFFFFF] dark:bg-[#202C33] px-3.5 py-2.5 rounded-2xl border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_1.5px_rgba(0,0,0,0.08)] flex items-center gap-1.5 min-w-[56px] justify-center">
                      <div className="w-1.5 h-1.5 bg-[#667781] dark:bg-[#8696A0] rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                      <div className="w-1.5 h-1.5 bg-[#667781] dark:bg-[#8696A0] rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                      <div className="w-1.5 h-1.5 bg-[#667781] dark:bg-[#8696A0] rounded-full animate-bounce"></div>
                    </div>
                  </div>
                </div>
              )}
              </div>
            </div>

            {showScrollButton && (
              <button
                type="button"
                onClick={scrollToBottom}
                aria-label="Scroll to bottom"
                title="Scroll to bottom"
                className="absolute bottom-[78px] right-4 w-10 h-10 flex items-center justify-center bg-white/95 dark:bg-[#202C33]/95 backdrop-blur-md rounded-full shadow-[0_2px_8px_rgba(11,20,26,0.22)] z-30 text-[#54656F] dark:text-[#AEBAC1] hover:bg-zinc-50 dark:hover:bg-[#2A3942] transition-colors border border-black/[0.06] dark:border-white/[0.08] cursor-pointer active:scale-95"
              >
                <ChevronDown size={22} strokeWidth={2.2} />
              </button>
            )}

            {/* Redesigned Full-Viewport Send File Modal */}
            <AnimatePresence>
              {showAttachmentModal && (() => {
                const hasMultiple = mediaPreviews.length > 1;
                const activeItem = hasMultiple
                  ? mediaPreviews[mediaActiveIndex]
                  : {
                      type: attachmentType,
                      fileName: attachmentFileName,
                      contentType: attachmentContentType,
                      fileSize: attachmentFileSize,
                      pathBase64: attachmentPathBase64,
                    };

                const selectPreviewAt = (idx: number) => {
                  const p = mediaPreviews[idx];
                  if (!p) return;
                  setMediaActiveIndex(idx);
                  setAttachmentFileName(p.fileName);
                  setAttachmentContentType(p.contentType);
                  setAttachmentFileSize(p.fileSize);
                  setAttachmentPathBase64(p.pathBase64);
                  setAttachmentType(p.type);
                };

                return (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="absolute inset-0 z-[105] bg-zinc-50 dark:bg-[#0B141A] flex flex-col select-none"
                  >
                    {/* Minimal Top Bar */}
                    {hasMultiple && (
                      <header className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-3 py-2.5 bg-gradient-to-b from-white/85 via-white/45 to-transparent dark:from-black/75 dark:via-black/35 dark:to-transparent pointer-events-none">
                        <div className="w-11" />

                        <span className="text-xs font-semibold tabular-nums text-zinc-900 dark:text-white bg-white/80 dark:bg-black/50 border border-black/10 dark:border-white/15 px-3 py-1.5 rounded-full backdrop-blur-md shadow-sm">
                          {mediaActiveIndex + 1} / {mediaPreviews.length}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => deletePreviewItem(e, mediaActiveIndex)}
                          className="pointer-events-auto min-w-[44px] min-h-[44px] rounded-full bg-white/80 dark:bg-black/50 hover:bg-rose-50 dark:hover:bg-rose-950/70 text-zinc-900 hover:text-rose-600 dark:text-white dark:hover:text-rose-400 border border-black/10 dark:border-white/15 backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer shadow-sm"
                          aria-label="Remove current file"
                          title="Remove file"
                        >
                          <Trash2 size={18} />
                        </button>
                      </header>
                    )}

                    {/* Full-Bleed Aspect-Ratio Media Stage */}
                    <div className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
                      {isPreparingAttachments ? (
                        <div className="flex flex-col items-center gap-3 text-zinc-700 dark:text-zinc-200">
                          <LoaderCircle size={34} className="animate-spin text-[#00A884]" />
                          <span className="text-xs font-medium">Preparing files...</span>
                        </div>
                      ) : activeItem?.type === MessageType.Image && activeItem.pathBase64 ? (
                        <img
                          src={activeItem.pathBase64}
                          alt="Selected image"
                          className="w-full h-full object-contain"
                        />
                      ) : activeItem?.type === MessageType.Video && activeItem.pathBase64 ? (
                        <WhatsAppVideoPlayer
                          src={activeItem.pathBase64}
                          fileName={activeItem.fileName}
                          contentType={activeItem.contentType}
                          className="w-full h-full"
                        />
                      ) : activeItem?.type === MessageType.Audio && activeItem.pathBase64 ? (
                        <div className="flex flex-col items-center gap-5 w-full max-w-sm px-6">
                          <FileTypeDisplay
                            fileName={activeItem.fileName || 'Audio'}
                            contentType={activeItem.contentType}
                            fileSize={activeItem.fileSize}
                          />
                          <div className="w-full">
                            <AudioAttachmentPlayer
                              mediaUrl={activeItem.pathBase64}
                              fileName={activeItem.fileName}
                              fileSize={activeItem.fileSize}
                            />
                          </div>
                        </div>
                      ) : (
                        <FileTypeDisplay
                          fileName={activeItem?.fileName || 'Document'}
                          contentType={activeItem?.contentType}
                          fileSize={activeItem?.fileSize}
                        />
                      )}

                      {/* Prev / Next Arrows — dark in light theme, white in dark theme */}
                      {hasMultiple && mediaActiveIndex > 0 && (
                        <button
                          type="button"
                          onClick={() => selectPreviewAt(mediaActiveIndex - 1)}
                          aria-label="Previous file"
                          className="absolute left-3 top-1/2 -translate-y-1/2 z-20 min-w-[44px] min-h-[44px] rounded-full bg-white/80 dark:bg-black/55 hover:bg-white dark:hover:bg-black/75 border border-black/10 dark:border-white/15 text-zinc-900 dark:text-white flex items-center justify-center shadow-md backdrop-blur-md transition-all active:scale-95 cursor-pointer"
                        >
                          <ChevronLeft size={26} />
                        </button>
                      )}
                      {hasMultiple && mediaActiveIndex < mediaPreviews.length - 1 && (
                        <button
                          type="button"
                          onClick={() => selectPreviewAt(mediaActiveIndex + 1)}
                          aria-label="Next file"
                          className="absolute right-3 top-1/2 -translate-y-1/2 z-20 min-w-[44px] min-h-[44px] rounded-full bg-white/80 dark:bg-black/55 hover:bg-white dark:hover:bg-black/75 border border-black/10 dark:border-white/15 text-zinc-900 dark:text-white flex items-center justify-center shadow-md backdrop-blur-md transition-all active:scale-95 cursor-pointer"
                        >
                          <ChevronLeft size={26} className="rotate-180" />
                        </button>
                      )}
                    </div>

                    {/* Bottom Strip + Caption + Send Bar */}
                    <div className="shrink-0 bg-white/95 dark:bg-[#111B21]/95 backdrop-blur-md border-t border-black/8 dark:border-white/10 px-3 pt-2.5 pb-safe flex flex-col gap-2.5">
                      {hasMultiple && (
                        <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                          {mediaPreviews.map((p, idx) => {
                            const isActive = idx === mediaActiveIndex;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => selectPreviewAt(idx)}
                                className={`relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                                  isActive
                                    ? 'border-[#00A884] scale-105 shadow-sm'
                                    : 'border-transparent opacity-65 hover:opacity-100'
                                }`}
                              >
                                {p.type === MessageType.Image ? (
                                  <img src={p.pathBase64 || undefined} alt="" className="w-full h-full object-cover" />
                                ) : p.type === MessageType.Video ? (
                                  <div className="w-full h-full relative bg-zinc-900">
                                    <video src={p.pathBase64 || undefined} muted className="w-full h-full object-cover pointer-events-none" />
                                    <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                                      <Play size={13} className="text-white fill-white" />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="w-full h-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300">
                                    <FileText size={18} />
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center gap-2.5 pb-2">
                        <button
                          type="button"
                          onClick={handleCancelAttachment}
                          className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-zinc-100 dark:bg-[#11171B] hover:bg-rose-50 dark:hover:bg-rose-950/60 text-zinc-900 hover:text-rose-600 dark:text-white dark:hover:text-rose-400 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                          aria-label="Cancel all file operations"
                          title="Cancel all files"
                        >
                          <X size={20} />
                        </button>
                        <input
                          type="text"
                          autoComplete="off"
                          placeholder="Add a caption..."
                          className="flex-1 min-h-[44px] bg-zinc-100 dark:bg-[#11171B] border border-black/5 dark:border-white/10 text-zinc-900 dark:text-white rounded-full px-4 py-2.5 outline-none text-sm placeholder-zinc-500 dark:placeholder-zinc-400 focus:border-[#00A884] transition-colors"
                          value={attachmentCaption}
                          onChange={e => setAttachmentCaption(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              e.stopPropagation();
                              handleSendAttachment();
                            }
                          }}
                          disabled={isPreparingAttachments}
                        />
                        <button
                          type="button"
                          disabled={isPreparingAttachments}
                          onClick={handleSendAttachment}
                          style={{ backgroundColor: sentBubbleBg, color: sentBubbleText }}
                          className="w-12 h-12 rounded-full hover:brightness-110 active:scale-95 flex items-center justify-center shrink-0 shadow-md transition-all cursor-pointer disabled:opacity-50"
                          aria-label="Send file"
                          title="Send"
                        >
                          <WhatsAppSendIcon className="w-[22px] h-[22px] ml-0.5" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })()}
            </AnimatePresence>

            {/* Input Area — Transparent so chat wallpaper shines right behind input & buttons */}
            <div
              className="bg-transparent px-2.5 pt-2 shrink-0 flex flex-col relative z-10"
              style={{ paddingBottom: 'calc(1rem + var(--safe-area-bottom))' }}
            >
              {/* WhatsApp-style Floating Attachment Popup Menu */}
              <WhatsAppAttachmentSheet
                open={showAttachmentSheet}
                onClose={() => setShowAttachmentSheet(false)}
                onSelectDocument={() => fileInputRef.current?.click()}
                onSelectCamera={() => setShowCameraModal(true)}
                onSelectGallery={() => mediaInputRef.current?.click()}
                onSelectAudio={() => audioInputRef.current?.click()}
              />

              {/* WhatsApp-style Full-Screen Camera Modal (Photo & Video) */}
              <WhatsAppCameraModal
                open={showCameraModal}
                onClose={() => setShowCameraModal(false)}
                onOpenGallery={() => mediaInputRef.current?.click()}
                onCaptured={(file) => {
                  setShowCameraModal(false);
                  const reader = new FileReader();
                  const opId = ++attachmentOpIdRef.current;
                  setMediaPreviews([]);
                  setMediaActiveIndex(0);
                  setAttachmentCaption('');
                  setIsPreparingAttachments(true);
                  setShowAttachmentModal(true);
                  const determinedType = file.type.startsWith('video/') ? MessageType.Video : MessageType.Image;
                  reader.onloadend = () => {
                    if (attachmentOpIdRef.current !== opId || !reader.result) return;
                    const item: MediaPreviewItem = {
                      fileName: file.name,
                      contentType: file.type || (determinedType === MessageType.Video ? 'video/webm' : 'image/jpeg'),
                      fileSize: file.size,
                      pathBase64: reader.result as string,
                      type: determinedType,
                    };
                    setIsPreparingAttachments(false);
                    setMediaPreviews([item]);
                    setMediaActiveIndex(0);
                    setAttachmentFileName(item.fileName);
                    setAttachmentContentType(item.contentType);
                    setAttachmentFileSize(item.fileSize);
                    setAttachmentPathBase64(item.pathBase64);
                    setAttachmentThumbnailPath('');
                    setAttachmentType(item.type);
                  };
                  reader.readAsDataURL(file);
                }}
              />

              {isSendingAttachment && (
                <div className="bg-[#FFFFFF] dark:bg-[#202C33] px-3 py-1.5 mb-2 rounded-full border border-zinc-200 dark:border-zinc-700 inline-flex self-end mr-[52px] items-center gap-2 shadow-sm">
                  <LoaderCircle size={14} className="animate-spin text-[#00A884] shrink-0" />
                  <button
                    type="button"
                    onClick={handleCancelAttachment}
                    className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white p-0.5 shrink-0 cursor-pointer"
                    aria-label="Cancel sending files"
                    title="Cancel upload"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
              {replyTo && (
                <div
                  style={{
                    backgroundColor: sentBubbleBg,
                    color: sentBubbleText,
                    borderLeftColor: sentBubbleIsLight ? 'rgba(17, 27, 33, 0.35)' : 'rgba(255, 255, 255, 0.78)',
                  }}
                  className="px-3 py-2 mb-2 rounded-xl border-l-4 flex justify-between items-center gap-2 mr-[52px] shadow-sm text-xs"
                >
                  <div className="min-w-0 flex-1">
                    {renderReplyPreviewBody(
                      replyTo,
                      'composer',
                      activeChat?.id ? `chat:${activeChat.id}` : undefined,
                      sentBubbleIsLight,
                      true
                    )}
                  </div>
                  <button
                    onClick={() => setReplyTo(null)}
                    style={{ color: sentBubbleIsLight ? 'rgba(17, 27, 33, 0.72)' : 'rgba(255, 255, 255, 0.85)' }}
                    className="hover:opacity-100 opacity-85 p-1 shrink-0 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
              {isRecording && (isRecordingLocked || recordingState === 'paused') ? (
                <div className="-mx-2.5 -mb-2 -mt-1">
                  <WhatsAppLockedRecordingPanel
                    stream={recordingStream}
                    recordingState={recordingState}
                    duration={recordingDuration}
                    isPreviewPlaying={isPreviewPlaying}
                    previewCurrentTime={previewCurrentTime}
                    onTogglePreviewPlay={handleTogglePreviewPlay}
                    onSeekPreview={handleSeekPreview}
                    onDelete={deleteRecordingAudio}
                    onPause={pauseRecordingAudio}
                    onResume={startRecordingAudio}
                    onSend={stopRecordingAudio}
                  />
                </div>
              ) : (
              <div className="flex items-end gap-2 w-full relative">
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  className="hidden" 
                  onChange={handleAttachmentUpload}
                  multiple
                />
                <input 
                  type="file" 
                  ref={mediaInputRef} 
                  className="hidden" 
                  accept="image/*,video/*"
                  onChange={handleAttachmentUpload}
                  multiple
                />
                <input 
                  type="file" 
                  ref={audioInputRef} 
                  className="hidden" 
                  accept="audio/*"
                  onChange={handleAttachmentUpload}
                  multiple
                />
                
                {/* WhatsApp Rounded Pill Message Input (70% transparent frosted glass) */}
                <div className="flex-1 bg-white/30 dark:bg-[#11171B]/30 backdrop-blur-xl backdrop-saturate-150 border border-white/40 dark:border-white/15 shadow-[0_2px_10px_rgba(0,0,0,0.12)] overflow-hidden flex items-end relative rounded-[26px] min-h-[46px] px-2 box-border">
                {isRecording ? (
                  <WhatsAppSlideCancelBar
                    dragOffsetX={micDragOffsetX}
                    duration={recordingDuration}
                  />
                ) : (
                  <>
                    <textarea 
                      autoComplete="off"
                      ref={messageInputRef}
                      value={messageText}
                      onChange={(e) => {
                        setMessageText(e.target.value);
                        handleLocalUserTyping();
                      }}
                      placeholder="Message"
                      className="block flex-1 bg-transparent resize-none max-h-28 min-h-[44px] pl-3 pr-1 py-[11px] text-[15px] leading-[22px] text-[#111B21] dark:text-[#E9EDEF] focus:outline-none placeholder-[#667781] dark:placeholder-[#8696A0]"
                      rows={1}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                    />

                    {/* WhatsApp Paperclip Attachment Button */}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setShowAttachmentSheet((prev) => !prev);
                      }}
                      className="w-9 h-9 mb-[3px] flex items-center justify-center text-[#54656F] hover:text-zinc-900 dark:text-[#8696A0] dark:hover:text-zinc-100 shrink-0 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer -rotate-45"
                      title="Attach"
                      aria-label="Attach files or media"
                    >
                      <Paperclip size={21} />
                    </button>

                    {/* WhatsApp Camera Button (hidden when user is typing, just like WhatsApp) */}
                    {messageText.trim().length === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setShowAttachmentSheet(false);
                          setShowCameraModal(true);
                        }}
                        className="w-9 h-9 mb-[3px] flex items-center justify-center text-[#54656F] hover:text-zinc-900 dark:text-[#8696A0] dark:hover:text-zinc-100 shrink-0 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        title="Camera"
                        aria-label="Open camera to take photo or video"
                      >
                        <Camera size={21} />
                      </button>
                    )}
                  </>
                )}
              </div>
              
              {messageText.trim().length > 0 ? (
                <button 
                  onClick={handleSendMessage}
                  style={{ backgroundColor: sentBubbleBg, color: sentBubbleText }}
                  className="w-[46px] h-[46px] hover:brightness-110 flex items-center justify-center shrink-0 transition-all rounded-full shadow-md active:scale-95 cursor-pointer"
                  title="Send Message"
                  aria-label="Send message"
                >
                  <WhatsAppSendIcon className="w-[21px] h-[21px] ml-0.5" />
                </button>
              ) : (
                <div className="relative shrink-0">
                  <AnimatePresence>
                    {isRecording && !isRecordingLocked && (
                      <WhatsAppLockPill
                        dragOffsetX={micDragOffsetX}
                        dragOffsetY={micDragOffsetY}
                        duration={recordingDuration}
                      />
                    )}
                  </AnimatePresence>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {}
                      micHoldStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
                      micLockedDuringDragRef.current = false;
                      micCancelledDuringDragRef.current = false;
                      setMicDragOffsetX(0);
                      setMicDragOffsetY(0);
                      if (!isRecording) {
                        startRecordingAudio();
                      }
                    }}
                    onPointerMove={(e) => {
                      const start = micHoldStartRef.current;
                      if (!start || micLockedDuringDragRef.current || micCancelledDuringDragRef.current) return;
                      const dx = Math.min(0, e.clientX - start.x);
                      const dy = Math.min(0, e.clientY - start.y);
                      setMicDragOffsetX(dx);
                      setMicDragOffsetY(dy);

                      if (dy <= -65) {
                        micLockedDuringDragRef.current = true;
                        setIsRecordingLocked(true);
                        setMicDragOffsetX(0);
                        setMicDragOffsetY(0);
                        triggerHaptic('medium');
                      } else if (dx <= -100) {
                        micCancelledDuringDragRef.current = true;
                        deleteRecordingAudio();
                      }
                    }}
                    onPointerUp={() => {
                      const start = micHoldStartRef.current;
                      micHoldStartRef.current = null;
                      setMicDragOffsetX(0);
                      setMicDragOffsetY(0);
                      if (micCancelledDuringDragRef.current || micLockedDuringDragRef.current) return;
                      const heldMs = start ? Date.now() - start.time : 0;
                      // Short tap opens hands-free locked recorder panel; long hold sends on release
                      if (heldMs < 320) {
                        setIsRecordingLocked(true);
                      } else if (isRecording) {
                        stopRecordingAudio();
                      }
                    }}
                    onPointerCancel={() => {
                      micHoldStartRef.current = null;
                      setMicDragOffsetX(0);
                      setMicDragOffsetY(0);
                    }}
                    style={
                      isRecording && !isRecordingLocked
                        ? {
                            backgroundColor: sentBubbleBg,
                            color: sentBubbleText,
                            boxShadow: `0 0 0 6px ${sentBubbleBg}44`,
                            transform: `translate(${Math.max(-96, micDragOffsetX)}px, ${Math.max(-56, micDragOffsetY)}px) scale(1.18)`,
                          }
                        : {
                            backgroundColor: sentBubbleBg,
                            color: sentBubbleText,
                          }
                    }
                    className={`w-[46px] h-[46px] flex items-center justify-center shrink-0 transition-[filter,box-shadow] rounded-full shadow-md cursor-pointer select-none touch-none ${
                      isRecording ? '' : 'hover:brightness-110 active:scale-95'
                    }`}
                    title="Hold to record, slide left to cancel, pull up to lock"
                    aria-label="Record voice note"
                  >
                    <Mic size={21} />
                  </button>
                </div>
              )}
              </div>
              )}
            </div>

            {/* WhatsApp-style Chat Information Overlay (Groups & Non-Groups) */}
            <AnimatePresence>
              {showChatInfo && activeChat && (
                <ChatInfoOverlay
                  activeChat={activeChat}
                  messages={messages}
                  allChats={localChatList}
                  availablePersons={availablePersons}
                  currentUserId={currentUserId}
                  onlineUsers={onlineUsers}
                  chatThemeColor={chatThemeColor}
                  isEditingGroupChat={isEditingGroupChat}
                  setIsEditingGroupChat={setIsEditingGroupChat}
                  editGroupName={editGroupName}
                  setEditGroupName={setEditGroupName}
                  editGroupDescription={editGroupDescription}
                  setEditGroupDescription={setEditGroupDescription}
                  editGroupImagePreview={editGroupImagePreview}
                  setEditGroupImagePreview={setEditGroupImagePreview}
                  setEditGroupImage={setEditGroupImage}
                  isUpdatingGroup={isUpdatingGroup}
                  isManagingParticipants={isManagingParticipants}
                  onClose={() => setShowChatInfo(false)}
                  onStartVoiceCall={() => handleTriggerStartCall(1)}
                  onStartVideoCall={() => handleTriggerStartCall(2)}
                  onOpenSearch={() => setIsSearchingMessages(true)}
                  onOpenMediaPreview={(items, idx) => handleOpenMediaPreview(items, idx)}
                  onSaveGroupEdit={handleUpdateGroupChat}
                  onPickGroupImage={(dataUrl) => {
                    setCropImageSrc(dataUrl);
                    setCropperTarget('edit');
                    setShowCropper(true);
                  }}
                  onAddParticipants={handleAddParticipantsList}
                  onRemoveParticipant={handleRemoveParticipant}
                  onOpenDirectChat={(pId, pName) => handleRedirectToUserDirectChat(pId, pName)}
                  onOpenGroupChat={(group) => setActiveChat(group)}
                  onExportChat={exportChatHistory}
                  onDeleteChat={() => setShowDeleteConfirm(true)}
                  onToast={triggerToast}
                />
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Per-Chat & Multi-Chat Theme Editor Overlay (keeps App Header visible) */}
      <AnimatePresence>
        {themeEditorTarget && (
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="absolute inset-0 z-[110] flex flex-col"
          >
            <ChatThemeEditor
              mode="chat"
              chatId={themeEditorTarget.id}
              chatName={themeEditorTarget.name}
              chats={localChatList.map((c) => ({
                id: String(c.id),
                name: c.name || (c.isGroup ? 'Group Chat' : 'Direct Chat'),
                isGroup: !!c.isGroup,
              }))}
              onBack={() => setThemeEditorTarget(null)}
              onApplied={(msg) => triggerToast(msg)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* WhatsApp-style Two-Step New Group Overlay */}
      <AnimatePresence>
        {showCreateGroup && (() => {
          const otherContacts = availablePersons.filter(
            (p) => Number(p.id || p.Id) !== Number(currentUserId)
          );
          const selectedMemberIds = newGroupParticipants.filter(
            (id) => Number(id) !== Number(currentUserId)
          );
          const selectedMembers = otherContacts.filter((p) =>
            selectedMemberIds.includes(Number(p.id || p.Id)) ||
            selectedMemberIds.includes(p.id || p.Id)
          );
          const visibleContacts = otherContacts.filter((p) => {
            if (!groupMemberSearchQuery.trim()) return true;
            const name = (p.name || p.Name || '').toLowerCase();
            return name.includes(groupMemberSearchQuery.toLowerCase());
          });

          const toggleMember = (personId: number) => {
            if (Number(personId) === Number(currentUserId)) return;
            triggerHaptic('light');
            setNewGroupParticipants((prev) =>
              prev.includes(personId)
                ? prev.filter((pId) => pId !== personId)
                : [...prev, personId]
            );
          };

          const handleCreateGroupSubmit = async () => {
            if (!newGroupName.trim()) {
              setChatGroupError('Please provide a group subject');
              return;
            }
            if (selectedMemberIds.length === 0) {
              setChatGroupError('Select at least 1 member');
              setNewGroupStep('members');
              return;
            }
            setChatGroupError('');
            setIsCreatingGroup(true);
            try {
              const res = await createGroupChat(
                newGroupName.trim(),
                newGroupDescription.trim(),
                newGroupParticipants,
                newGroupImage
              );
              console.log('CreateGroupChatDto Success:', res);
              await fetchChats();
              setNewGroupName('');
              setNewGroupDescription('');
              setNewGroupParticipants([]);
              setNewGroupImage(null);
              setGroupImagePreview(null);
              setNewGroupStep('members');
              setIsSearchingGroupMembers(false);
              setGroupMemberSearchQuery('');
              setShowCreateGroup(false);
              setShowDirectMessage(false);
              setIsSearchingContacts(false);
              setContactSearchQuery('');
            } catch (err: any) {
              setChatGroupError(err?.response?.data?.message || err?.message || 'Failed to create group');
            } finally {
              setIsCreatingGroup(false);
            }
          };

          return (
            <motion.div
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="absolute inset-0 z-[100] bg-white dark:bg-zinc-950 flex flex-col"
            >
              {/* Header */}
              <header className="h-[60px] px-2 flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    if (newGroupStep === 'details') {
                      setNewGroupStep('members');
                      setChatGroupError('');
                    } else {
                      setShowCreateGroup(false);
                      setIsSearchingGroupMembers(false);
                      setGroupMemberSearchQuery('');
                      setChatGroupError('');
                    }
                  }}
                  className="w-11 h-11 rounded-full flex items-center justify-center text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                  aria-label="Back"
                >
                  <ArrowLeft size={22} />
                </button>

                {newGroupStep === 'members' && isSearchingGroupMembers ? (
                  <div className="flex-1 relative flex items-center">
                    <input
                      type="search"
                      autoFocus
                      autoComplete="off"
                      value={groupMemberSearchQuery}
                      onChange={(e) => setGroupMemberSearchQuery(e.target.value)}
                      placeholder="Search contacts..."
                      className="w-full bg-zinc-100 dark:bg-zinc-800 rounded-full py-2 pl-4 pr-9 text-sm text-zinc-900 dark:text-zinc-100 outline-none placeholder-zinc-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIsSearchingGroupMembers(false);
                        setGroupMemberSearchQuery('');
                      }}
                      className="absolute right-2.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      aria-label="Close search"
                    >
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex-1 min-w-0">
                      <h2 className="text-[17px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
                        New group
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-tight mt-0.5 tabular-nums">
                        {newGroupStep === 'members'
                          ? selectedMemberIds.length > 0
                            ? `${selectedMemberIds.length} of ${otherContacts.length} selected`
                            : 'Add members'
                          : 'Add subject'}
                      </p>
                    </div>
                    {newGroupStep === 'members' && (
                      <button
                        type="button"
                        onClick={() => setIsSearchingGroupMembers(true)}
                        className="w-11 h-11 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                        aria-label="Search members"
                      >
                        <Search size={20} />
                      </button>
                    )}
                  </>
                )}
              </header>

              {/* Step 1: Select Members */}
              {newGroupStep === 'members' ? (
                <div className="flex-1 flex flex-col min-h-0 relative">
                  {/* Horizontal Selected Member Chips */}
                  <AnimatePresence initial={false}>
                    {selectedMembers.length > 0 && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 shrink-0"
                      >
                        <div className="flex items-start gap-3 px-4 py-3 overflow-x-auto no-scrollbar">
                          {selectedMembers.map((person) => {
                            const personId = person.id || person.Id;
                            const pName = person.name || person.Name || 'Unknown';
                            const firstName = pName.split(' ')[0];
                            const pImg = person.imageUrl || person.ImageUrl || person.profileImageUrl || person.ProfileImageUrl;
                            return (
                              <button
                                key={personId}
                                type="button"
                                onClick={() => toggleMember(personId)}
                                className="flex flex-col items-center gap-1 w-14 shrink-0 cursor-pointer group"
                              >
                                <div className="relative w-12 h-12">
                                  <div className="w-12 h-12 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-600 dark:text-zinc-300 border border-black/10 dark:border-white/10">
                                    {pImg ? (
                                      <AuthImage src={pImg} alt={pName} className="w-full h-full object-cover" priority={FilePriority.LOW} fallback={<span>{pName.charAt(0).toUpperCase()}</span>} />
                                    ) : (
                                      pName.charAt(0).toUpperCase()
                                    )}
                                  </div>
                                  <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-zinc-600 text-white border-2 border-white dark:border-zinc-950 flex items-center justify-center group-hover:bg-rose-500 transition-colors">
                                    <X size={10} strokeWidth={3} />
                                  </span>
                                </div>
                                <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate w-full text-center">
                                  {firstName}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Contacts List */}
                  <div className="flex-1 overflow-y-auto pb-24">
                    <div className="px-4 pt-3 pb-1.5">
                      <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                        Contacts
                      </span>
                    </div>

                    {visibleContacts.length === 0 ? (
                      <div className="py-16 px-6 text-center text-sm text-zinc-400 font-medium">
                        {groupMemberSearchQuery.trim()
                          ? `No contacts matching "${groupMemberSearchQuery}"`
                          : 'No contacts available.'}
                      </div>
                    ) : (
                      visibleContacts.map((person) => {
                        const personId = person.id || person.Id;
                        const isSelected = newGroupParticipants.includes(personId);
                        const pName = person.name || person.Name || 'Unknown Person';
                        const pImg = person.imageUrl || person.ImageUrl || person.profileImageUrl || person.ProfileImageUrl;

                        return (
                          <button
                            key={personId}
                            type="button"
                            onClick={() => toggleMember(personId)}
                            className="w-full flex items-center gap-3.5 px-4 py-3 min-h-[64px] hover:bg-zinc-50 dark:hover:bg-zinc-900 active:bg-zinc-100 dark:active:bg-zinc-800 transition-colors text-left cursor-pointer"
                          >
                            <div className="relative w-11 h-11 shrink-0">
                              <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-sm font-bold text-zinc-600 dark:text-zinc-300 border border-black/5 dark:border-white/10">
                                {pImg ? (
                                  <AuthImage src={pImg} alt={pName} className="w-full h-full object-cover" priority={FilePriority.LOW} fallback={<span>{pName.charAt(0).toUpperCase()}</span>} />
                                ) : (
                                  pName.charAt(0).toUpperCase()
                                )}
                              </div>
                              {isSelected && (
                                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#00A884] text-white border-2 border-white dark:border-zinc-950 flex items-center justify-center shadow-sm">
                                  <Check size={11} strokeWidth={3} />
                                </span>
                              )}
                            </div>
                            <span className="flex-1 min-w-0 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {pName}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Floating Next Arrow Button */}
                  <AnimatePresence>
                    {selectedMemberIds.length > 0 && (
                      <motion.button
                        type="button"
                        initial={{ scale: 0.6, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.6, opacity: 0 }}
                        onClick={() => {
                          triggerHaptic('medium');
                          setIsSearchingGroupMembers(false);
                          setGroupMemberSearchQuery('');
                          setChatGroupError('');
                          setNewGroupStep('details');
                        }}
                        style={{ backgroundColor: '#00A884' }}
                        className="absolute bottom-6 right-5 w-14 h-14 rounded-2xl text-white shadow-[0_8px_24px_rgba(0,168,132,0.4)] flex items-center justify-center hover:brightness-105 active:scale-95 transition-all cursor-pointer"
                        aria-label="Next"
                      >
                        <ArrowRight size={24} />
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                /* Step 2: Group Subject, Icon & Members Summary */
                <div className="flex-1 flex flex-col min-h-0 relative">
                  <div className="flex-1 overflow-y-auto pb-24">
                    {/* Avatar + Subject Row */}
                    <div className="px-5 py-6 flex items-center gap-4 border-b border-zinc-100 dark:border-zinc-900">
                      <div className="flex flex-col items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const el = document.getElementById('group_img_upload');
                            if (el) el.click();
                          }}
                          className="w-16 h-16 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center overflow-hidden relative cursor-pointer hover:opacity-90 transition-opacity border border-black/10 dark:border-white/10"
                          aria-label="Choose group icon"
                        >
                          {groupImagePreview ? (
                            <img src={groupImagePreview || undefined} alt="Group Preview" className="w-full h-full object-cover" />
                          ) : (
                            <Camera size={24} className="text-zinc-500 dark:text-zinc-400" />
                          )}
                        </button>
                        {groupImagePreview && (
                          <button
                            type="button"
                            onClick={() => {
                              setGroupImagePreview(null);
                              setNewGroupImage(null);
                            }}
                            className="text-[10px] text-rose-500 font-bold cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                        <input
                          id="group_img_upload"
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files && e.target.files.length > 0) {
                              const file = e.target.files[0];
                              const reader = new FileReader();
                              reader.readAsDataURL(file);
                              reader.onload = () => {
                                setCropImageSrc(reader.result as string);
                                setCropperTarget('create');
                                setShowCropper(true);
                              };
                            }
                          }}
                        />
                      </div>

                      <div className="flex-1 flex flex-col gap-3 min-w-0">
                        <input
                          type="text"
                          autoFocus
                          autoComplete="off"
                          placeholder="Group name"
                          value={newGroupName}
                          onChange={(e) => {
                            setNewGroupName(e.target.value);
                            if (chatGroupError) setChatGroupError('');
                          }}
                          className="w-full py-2 bg-transparent border-b-2 border-[#00A884] text-[15px] text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 font-semibold focus:outline-none"
                        />
                        <input
                          type="text"
                          autoComplete="off"
                          placeholder="Group description (optional)"
                          value={newGroupDescription}
                          onChange={(e) => setNewGroupDescription(e.target.value)}
                          className="w-full py-1.5 bg-transparent border-b border-zinc-200 dark:border-zinc-700 focus:border-[#00A884] text-xs text-zinc-700 dark:text-zinc-300 placeholder-zinc-400 focus:outline-none"
                        />
                      </div>
                    </div>

                    {chatGroupError && (
                      <p className="px-5 pt-3 text-xs font-semibold text-rose-500">{chatGroupError}</p>
                    )}

                    {/* Members Preview Grid */}
                    <div className="px-5 pt-5">
                      <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-3 tabular-nums">
                        Members: {selectedMembers.length}
                      </p>
                      <div className="grid grid-cols-4 gap-3">
                        {selectedMembers.map((person) => {
                          const personId = person.id || person.Id;
                          const pName = person.name || person.Name || 'Unknown';
                          const firstName = pName.split(' ')[0];
                          const pImg = person.imageUrl || person.ImageUrl || person.profileImageUrl || person.ProfileImageUrl;
                          return (
                            <button
                              key={personId}
                              type="button"
                              onClick={() => toggleMember(personId)}
                              className="flex flex-col items-center gap-1 cursor-pointer group"
                              title={`Remove ${pName}`}
                            >
                              <div className="relative w-12 h-12">
                                <div className="w-12 h-12 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-600 dark:text-zinc-300 border border-black/10 dark:border-white/10">
                                  {pImg ? (
                                    <AuthImage src={pImg} alt={pName} className="w-full h-full object-cover" priority={FilePriority.LOW} fallback={<span>{pName.charAt(0).toUpperCase()}</span>} />
                                  ) : (
                                    pName.charAt(0).toUpperCase()
                                  )}
                                </div>
                                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-zinc-600 text-white border border-white dark:border-zinc-950 flex items-center justify-center group-hover:bg-rose-500 transition-colors">
                                  <X size={9} strokeWidth={3} />
                                </span>
                              </div>
                              <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate w-full text-center">
                                {firstName}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Floating Create Checkmark Button */}
                  <button
                    type="button"
                    disabled={isCreatingGroup}
                    onClick={handleCreateGroupSubmit}
                    style={{ backgroundColor: '#00A884' }}
                    className="absolute bottom-6 right-5 w-14 h-14 rounded-2xl text-white shadow-[0_8px_24px_rgba(0,168,132,0.4)] flex items-center justify-center hover:brightness-105 active:scale-95 transition-all disabled:opacity-60 cursor-pointer"
                    aria-label="Create group"
                  >
                    {isCreatingGroup ? <LoaderCircle size={22} className="animate-spin" /> : <Check size={26} strokeWidth={2.5} />}
                  </button>
                </div>
              )}
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Image Cropper Modal */}
      <AnimatePresence>
        {showCropper && cropImageSrc && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex flex-col"
          >
            <div className="flex-1 relative">
              <Cropper
                image={cropImageSrc}
                crop={crop}
                zoom={zoom}
                aspect={1}
                cropShape="round"
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={(_, croppedAreaPixels) => {
                  setCroppedAreaPixels(croppedAreaPixels as any);
                }}
              />
            </div>
            <div className="bg-white p-6 pb-8 flex justify-between items-center z-10 shrink-0 shadow-[0_-10px_20px_rgba(0,0,0,0.2)]">
               <button 
                 onClick={() => { setShowCropper(false); setCropImageSrc(null); setCrop({x:0,y:0}); setZoom(1); }}
                 className="px-6 py-3 font-bold text-zinc-500 rounded-xl hover:bg-zinc-100 transition-colors"
               >
                 Cancel
               </button>
               <button 
                 onClick={async () => {
                   if (cropImageSrc && croppedAreaPixels) {
                     try {
                        const croppedFile = await getCroppedImg(cropImageSrc, croppedAreaPixels);
                        if (cropperTarget === 'edit') {
                          setEditGroupImage(croppedFile);
                          setEditGroupImagePreview(URL.createObjectURL(croppedFile));
                        } else {
                          setNewGroupImage(croppedFile);
                          setGroupImagePreview(URL.createObjectURL(croppedFile));
                        }
                        setShowCropper(false);
                     } catch(e) { console.error("Cropping failed", e); }
                   }
                 }}
                 className="px-8 py-3 font-bold text-white bg-black rounded-xl hover:bg-zinc-800 transition-colors"
               >
                 Confirm Crop
               </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* WhatsApp-style Select Contact Full-Page Overlay */}
      <AnimatePresence>
        {showDirectMessage && (() => {
          const allContacts = [...availablePersons]
            .filter(p => Number(p.id || p.Id) !== Number(currentUserId))
            .sort((a, b) => {
              const nameA = (a.name || a.Name || '').toLowerCase();
              const nameB = (b.name || b.Name || '').toLowerCase();
              return nameA.localeCompare(nameB);
            });
          const filteredContacts = contactSearchQuery.trim()
            ? allContacts.filter(p => {
                const name = (p.name || p.Name || `User #${p.id || p.Id}`).toLowerCase();
                return name.includes(contactSearchQuery.trim().toLowerCase());
              })
            : allContacts;

          const closeSelectContact = () => {
            setShowDirectMessage(false);
            setIsSearchingContacts(false);
            setContactSearchQuery('');
            setChatDirectError('');
          };

          return (
            <motion.div
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="absolute inset-0 z-[90] flex flex-col bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
            >
              {/* Header */}
              <header className="h-16 px-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-between gap-2 shrink-0">
                {isSearchingContacts ? (
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSearchingContacts(false);
                        setContactSearchQuery('');
                      }}
                      className="w-11 h-11 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                      aria-label="Close contact search"
                    >
                      <ArrowLeft size={21} />
                    </button>
                    <input
                      type="text"
                      autoFocus
                      autoComplete="off"
                      value={contactSearchQuery}
                      onChange={(e) => setContactSearchQuery(e.target.value)}
                      placeholder="Search contacts..."
                      className="flex-1 min-w-0 bg-transparent border-0 text-sm font-medium text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none py-2"
                    />
                    {contactSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setContactSearchQuery('')}
                        className="w-11 h-11 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 shrink-0 cursor-pointer"
                        aria-label="Clear search"
                      >
                        <X size={18} />
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={closeSelectContact}
                        className="w-11 h-11 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                        aria-label="Back to chats"
                      >
                        <ArrowLeft size={21} />
                      </button>
                      <div className="min-w-0">
                        <h2 className="text-[17px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
                          Select contact
                        </h2>
                        <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 leading-tight">
                          {allContacts.length} {allContacts.length === 1 ? 'contact' : 'contacts'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSearchingContacts(true)}
                      className="w-11 h-11 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                      aria-label="Search contacts"
                    >
                      <Search size={20} />
                    </button>
                  </>
                )}
              </header>

              {/* Overlay Body */}
              <div className="flex-1 overflow-y-auto bg-white dark:bg-zinc-950 pb-6">
                {!isSearchingContacts && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setNewGroupParticipants([currentUserId]);
                      setNewGroupStep('members');
                      setIsSearchingGroupMembers(false);
                      setGroupMemberSearchQuery('');
                      setChatGroupError('');
                      setShowCreateGroup(true);
                    }}
                    className="w-full flex items-center gap-3.5 px-4 py-3 min-h-[64px] hover:bg-zinc-50 dark:hover:bg-zinc-900 active:bg-zinc-100 dark:active:bg-zinc-800 transition-colors text-left cursor-pointer border-b border-zinc-100 dark:border-zinc-900"
                  >
                    <div
                      style={{ backgroundColor: chatThemeColor }}
                      className="w-11 h-11 rounded-full text-white flex items-center justify-center shrink-0 shadow-sm"
                    >
                      <Users size={20} />
                    </div>
                    <span className="text-[15px] font-bold text-zinc-900 dark:text-zinc-100">
                      New group
                    </span>
                  </button>
                )}

                <div className="px-4 pt-4 pb-2">
                  <h3 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 tracking-wide">
                    Contacts
                  </h3>
                </div>

                {chatDirectError && (
                  <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-semibold text-red-600 dark:text-red-400">
                    {chatDirectError}
                  </div>
                )}

                {filteredContacts.length === 0 ? (
                  <div className="py-16 px-6 text-center text-zinc-400 text-sm font-medium">
                    {contactSearchQuery.trim()
                      ? `No contacts found matching "${contactSearchQuery}"`
                      : 'No contacts available.'}
                  </div>
                ) : (
                  <div className="flex flex-col">
                    {filteredContacts.map(person => {
                      const pId = person.id || person.Id;
                      const pName = person.name || person.Name || `User #${pId}`;
                      const pImg = person.imageUrl || person.ImageUrl || person.profileImageUrl || person.ProfileImageUrl;
                      const isSelected = newDirectUserId === pId;

                      return (
                        <button
                          key={pId}
                          type="button"
                          disabled={isCreatingDirect}
                          onClick={async () => {
                            if (isCreatingDirect) return;
                            triggerHaptic('light');
                            setNewDirectUserId(pId);
                            setChatDirectError('');
                            setIsCreatingDirect(true);
                            try {
                              const res = await createDirectChat(pId);
                              const chats = await fetchChats();
                              const newChat = chats?.find((c: any) => c.id === res.id?.toString() || c.id === res.Id?.toString())
                                || {
                                  id: res.id?.toString() ?? res.Id?.toString(),
                                  name: res.name || res.Name || pName,
                                  lastMessage: '',
                                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                  unread: 0,
                                  isGroup: false,
                                  participants: res.participants || res.Participants || []
                                };
                              setActiveChat(newChat);
                              setNewDirectUserId(null);
                              closeSelectContact();
                            } catch (err: any) {
                              setChatDirectError(err?.response?.data?.message || err?.message || 'Failed to create direct chat');
                            } finally {
                              setIsCreatingDirect(false);
                            }
                          }}
                          className="w-full flex items-center gap-3.5 px-4 py-2.5 min-h-[60px] hover:bg-zinc-50 dark:hover:bg-zinc-900 active:bg-zinc-100 dark:active:bg-zinc-800 transition-colors text-left cursor-pointer disabled:opacity-70"
                        >
                          <div className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 shrink-0">
                            {pImg ? (
                              <AuthImage
                                src={pImg}
                                alt={pName}
                                className="w-full h-full object-cover"
                                priority={FilePriority.LOW}
                                fallback={<span>{pName.charAt(0).toUpperCase()}</span>}
                              />
                            ) : (
                              pName.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-[15px] text-zinc-900 dark:text-zinc-100 truncate">
                              {pName}
                            </p>
                          </div>
                          {isSelected && isCreatingDirect && (
                            <LoaderCircle className="animate-spin text-zinc-500 shrink-0" size={18} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Delete Chat Confirmation Modal */}
      <AnimatePresence>
        {showDeleteConfirm && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4 select-none"
          >
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-sm flex flex-col shadow-2xl relative border-2 border-red-100"
            >
              <button 
                onClick={() => setShowDeleteConfirm(false)} 
                disabled={isDeletingChat}
                className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-800 disabled:opacity-50"
              >
                <X size={20}/>
              </button>
              
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full bg-red-50 border border-red-200 flex items-center justify-center text-red-500 shadow-sm shrink-0">
                  <Trash2 size={22} className="animate-pulse" />
                </div>
                <h2 className="text-lg font-black text-zinc-900 tracking-tight">Delete Chat Room</h2>
              </div>
              <p className="text-xs text-zinc-500 mb-6 leading-relaxed">
                Are you absolutely sure you want to delete <span className="font-bold text-zinc-800">"{activeChat ? activeChat.name : 'this chat'}"</span>? This action is permanent and completely irreversible.
              </p>
              
              <div className="flex gap-3 w-full">
                <button 
                  onClick={() => setShowDeleteConfirm(false)}
                  disabled={isDeletingChat}
                  className="flex-1 py-1.5 border border-zinc-200 text-zinc-600 font-extrabold hover:bg-zinc-50 transition-colors rounded-xl text-xs disabled:opacity-50"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleDeleteChat}
                  disabled={isDeletingChat}
                  className="flex-1 py-1.5 bg-red-600 hover:bg-red-700 text-white font-extrabold transition-colors rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
                >
                  {isDeletingChat ? <LoaderCircle className="animate-spin" size={12} /> : "Delete Chat"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>



      {/* Selected Message Action Menu Floating Overlay */}
      <AnimatePresence>
        {overlayMsg && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOverlayMessageId(null)}
            className="fixed inset-0 bg-zinc-955/45 backdrop-blur-md z-[150] select-none cursor-default"
          >
            {/* Highlighted Message Display in exactly same screen position */}
            {pressedMessageRect && (() => {
              const overlayBubbleIsLight = overlayMsg.isMe ? sentBubbleIsLight : receivedBubbleIsLight;
              const overlayBubbleTextColor = overlayMsg.isMe ? sentBubbleText : receivedBubbleText;
              const overlayBubbleMutedColor = overlayBubbleIsLight
                ? 'rgba(17, 27, 33, 0.62)'
                : 'rgba(255, 255, 255, 0.78)';
              return (
              <div 
                style={{
                  position: 'absolute',
                  top: pressedMessageRect.top,
                  ...(overlayMsg.isMe ? { right: window.innerWidth - pressedMessageRect.right } : { left: pressedMessageRect.left }),
                  width: pressedMessageRect.width,
                  minHeight: pressedMessageRect.height,
                  margin: 0,
                  pointerEvents: 'none',
                  ...(overlayMsg.isMe
                    ? { backgroundColor: sentBubbleBg, color: sentBubbleText }
                    : hasCustomReceivedBg
                    ? { backgroundColor: receivedBubbleBg, borderColor: 'rgba(0,0,0,0.08)', color: receivedBubbleText }
                    : {})
                }}
                className={`px-3 py-2 rounded-2xl shadow-lg max-w-[90%] inline-block ${
                  overlayMsg.isMe
                    ? `border-0 ${sentBubbleIsLight ? 'text-[#111B21]' : 'text-white'}`
                    : hasCustomReceivedBg
                    ? `border ${receivedBubbleIsLight ? 'text-[#111B21]' : 'text-white'}`
                    : 'border bg-[#FFFFFF] border-black/[0.06] dark:bg-[#202C33] dark:border-white/[0.06] text-[#111B21] dark:text-[#E9EDEF]'
                } scale-100 z-[160] overflow-visible`}
              >
                {!overlayMsg.isMe && activeChat?.isGroup && (
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-1 leading-tight">{overlayMsg.senderName}</p>
                )}

                {overlayMsg.replyTo && (
                  <div className={`mb-1.5 px-2.5 py-1.5 border-l-[3px] rounded-lg text-xs max-w-full ${
                    overlayMsg.isMe
                      ? sentBubbleIsLight
                        ? 'bg-black/[0.06] border-[#111B21]/35 text-[#111B21]'
                        : 'bg-black/15 border-white/75 text-white'
                      : hasCustomReceivedBg
                      ? receivedBubbleIsLight
                        ? 'bg-black/[0.06] border-[#111B21]/35 text-[#111B21]'
                        : 'bg-black/15 border-white/75 text-white'
                      : 'bg-[#F0F2F5] dark:bg-[#182229] border-[#54656F]/45 dark:border-[#8696A0]/55 text-[#111B21] dark:text-[#E9EDEF]'
                  }`}>
                    {renderReplyPreviewBody(
                      overlayMsg.replyTo,
                      overlayMsg.isMe ? 'outgoing' : 'incoming',
                      activeChat?.id ? `chat:${activeChat.id}` : undefined,
                      overlayMsg.isMe ? sentBubbleIsLight : receivedBubbleIsLight,
                      overlayMsg.isMe || hasCustomReceivedBg
                    )}
                  </div>
                )}

                {overlayMsg.attachments && overlayMsg.attachments.length > 0 ? (
                  <div className="flex flex-col gap-1.5 max-w-sm">
                    {renderMsgAttachments(overlayMsg)}
                    {overlayMsg.text && (
                      <p
                        style={{ color: overlayBubbleTextColor, fontSize: `${msgFontSize}px`, fontWeight: msgFontWeight }}
                        className="leading-[1.4] pt-1 break-words whitespace-pre-wrap"
                      >
                        {renderMessageTextWithLinks(overlayMsg.text, overlayBubbleIsLight)}
                      </p>
                    )}
                  </div>
                ) : (
                  overlayMsg.type === 'text' && overlayMsg.text && (() => {
                    const allLinks = extractAllUrls(overlayMsg.text);
                    const onlyLinks = isOnlyLinksText(overlayMsg.text);
                    return (
                      <div className="flex flex-col">
                        {allLinks.map((linkUrl, linkIdx) => (
                          <div key={`ov-${linkUrl}-${linkIdx}`}>
                            <LinkPreviewCard
                              url={linkUrl}
                              isLightBg={overlayBubbleIsLight}
                            />
                          </div>
                        ))}
                        {!onlyLinks && (
                          <p
                            style={{ color: overlayBubbleTextColor, fontSize: `${msgFontSize}px`, fontWeight: msgFontWeight }}
                            className="leading-[1.4] break-words whitespace-pre-wrap"
                          >
                            {renderMessageTextWithLinks(overlayMsg.text, overlayBubbleIsLight)}
                          </p>
                        )}
                      </div>
                    );
                  })()
                )}
                                
                {overlayMsg.type === 'audio' && !overlayMsg.attachments?.length && (() => {
                  const { avatarUrl: senderAvatar, initials } = resolveVoiceSenderInfo(overlayMsg);
                  return (
                    <VoicePlayer
                      mediaUrl={overlayMsg.mediaUrl}
                      duration={overlayMsg.duration}
                      scope={activeChat?.id ? `chat:${activeChat.id}` : undefined}
                      isMe={overlayMsg.isMe}
                      isLightBg={overlayBubbleIsLight}
                      avatarUrl={senderAvatar}
                      senderInitials={initials}
                      playedKey={`vn:${overlayMsg.id}:${overlayMsg.mediaUrl || ''}`}
                    />
                  );
                })()}

                <div style={{ color: overlayBubbleMutedColor }} className="flex items-center justify-end gap-1 mt-1 select-none">
                  <p className="text-[10px] leading-none font-medium tabular-nums shrink-0 whitespace-nowrap">{overlayMsg.time}</p>
                  {overlayMsg.isMe && (
                    <CheckCheck size={13} className={`${getMessageTickColor(overlayMsg, overlayBubbleIsLight)} shrink-0`} />
                  )}
                </div>
              </div>
              );
            })()}

            {/* Dynamic Alignment Options Menu */}
            <div 
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                width: '14rem',
                bottom: pressedMessageRect && (pressedMessageRect.top > window.innerHeight - pressedMessageRect.bottom) 
                  ? window.innerHeight - pressedMessageRect.top + 8 
                  : undefined,
                top: pressedMessageRect && !(pressedMessageRect.top > window.innerHeight - pressedMessageRect.bottom)
                  ? pressedMessageRect.bottom + 8
                  : undefined,
                right: pressedMessageRect && overlayMsg.isMe
                  ? window.innerWidth - pressedMessageRect.right
                  : undefined,
                left: pressedMessageRect && !overlayMsg.isMe
                  ? pressedMessageRect.left
                  : undefined,
              }}
              className="bg-white/95 dark:bg-[#1c1c1e]/95 backdrop-blur-md border border-zinc-200/50 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col py-1 z-[170]"
            >
              {/* Reply */}
              <button 
                onClick={() => {
                  setReplyTo(buildReplyPreview(overlayMsg));
                  setOverlayMessageId(null);
                  setTimeout(() => {
                    messageInputRef.current?.focus();
                  }, 100);
                }}
                className="w-full px-4 py-3 bg-transparent hover:bg-zinc-100 dark:hover:bg-zinc-850/80 transition-colors cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200 flex justify-between items-center text-left"
              >
                <span>Reply</span>
                <Reply size={16} className="text-zinc-500 dark:text-zinc-400" />
              </button>

              {/* Edit */}
              {overlayMsg.isMe && (getServerTime().getTime() - parseServerDate(overlayMsg.sentAt).getTime() <= 20 * 60 * 1000) && (
                <button 
                  onClick={() => {
                    handleTriggerEdit(overlayMsg);
                    setOverlayMessageId(null);
                  }}
                  className="w-full px-4 py-3 bg-transparent border-t border-zinc-100 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-850/80 transition-colors cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200 flex justify-between items-center text-left"
                >
                  <span>Edit</span>
                  <Edit2 size={16} className="text-zinc-500 dark:text-zinc-400" />
                </button>
              )}

              {/* Forward (only for plain text messages without media or document files) */}
              {!hasMediaOrDocument(overlayMsg) && (
                <button 
                  onClick={() => {
                    setMessageToForward(overlayMsg);
                    setOverlayMessageId(null);
                    setShowForwardDialog(true);
                  }}
                  className="w-full px-4 py-3 bg-transparent border-t border-zinc-100 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-850/80 transition-colors cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200 flex justify-between items-center text-left"
                >
                  <span>Forward</span>
                  <Forward size={16} className="text-zinc-500 dark:text-zinc-400" />
                </button>
              )}

              {/* Copy */}
              <button 
                onClick={() => {
                  if (overlayMsg.text) {
                    navigator.clipboard.writeText(overlayMsg.text);
                    triggerToast("Copied content to clipboard");
                  } else {
                    triggerToast("No text content to copy");
                  }
                  setOverlayMessageId(null);
                }}
                className="w-full px-4 py-3 bg-transparent border-t border-zinc-100 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-850/80 transition-colors cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200 flex justify-between items-center text-left"
              >
                <span>Copy</span>
                <Copy size={16} className="text-zinc-500 dark:text-zinc-400" />
              </button>

              {/* Resend */}
              {overlayMsg.status === 'failed' && (
                <button 
                  onClick={() => {
                    handleResendMessage(overlayMsg);
                  }}
                  className="w-full px-4 py-3 bg-transparent border-t border-zinc-100 dark:border-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200 flex justify-between items-center text-left"
                >
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">Resend</span>
                  <Repeat size={16} className="text-emerald-500 dark:text-emerald-400" />
                </button>
              )}

              {/* Delete in a delete color */}
              <button 
                onClick={() => {
                  if (!overlayMsg.isMe) {
                    alert("You cannot delete a message that was not sent by you.");
                    setOverlayMessageId(null);
                    return;
                  }
                  handleOverlayDelete(overlayMsg.id);
                }}
                className="w-full px-4 py-3 bg-transparent border-t border-zinc-100 dark:border-zinc-800 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer text-xs font-heavy text-red-650 flex justify-between items-center text-left"
              >
                <span className="text-red-600 dark:text-red-400 font-extrabold">Delete</span>
                <Trash2 size={16} className="text-red-500 dark:text-red-400" />
              </button>
            </div>

          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showForwardDialog && !hasMediaOrDocument(messageToForward) && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-zinc-950/45 backdrop-blur-md z-[160] flex items-center justify-center p-4 select-none cursor-default"
            onClick={() => { setShowForwardDialog(false); setMessageToForward(null); }}
          >
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-sm flex flex-col shadow-2xl relative border border-zinc-150 max-h-[80vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <button 
                onClick={() => { setShowForwardDialog(false); setMessageToForward(null); }} 
                className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-800"
              >
                <X size={18}/>
              </button>
              
              <div className="w-11 h-11 rounded-full bg-indigo-50 border border-indigo-105 flex items-center justify-center text-indigo-500 mb-4 shadow-sm shrink-0">
                <Forward size={20} />
              </div>

              <h2 className="text-md font-black text-zinc-900 mb-1 tracking-tight">Forward Secure Message</h2>
              <p className="text-xs text-zinc-500 mb-4 leading-relaxed">
                Choose a conversation to forward this packet to:
              </p>

              <div className="flex-1 overflow-y-auto max-h-[40vh] border border-zinc-100 rounded-2xl p-2 flex flex-col gap-1 bg-zinc-50/50">
                {localChatList.filter((chat) => !activeChat || String(chat.id) !== String(activeChat.id)).length === 0 ? (
                  <p className="text-xs text-zinc-400 p-4 text-center">No other rooms available</p>
                ) : localChatList.filter((chat) => !activeChat || String(chat.id) !== String(activeChat.id)).map((chat) => (
                  <button
                    key={chat.id}
                    onClick={() => handleForwardMessage(chat.id)}
                    className="w-full flex items-center gap-3 p-2.5 hover:bg-white hover:shadow-sm rounded-xl text-left border border-transparent hover:border-zinc-100/60 transition-all group lg:min-h-[48px]"
                  >
                    <div className="w-9 h-9 rounded-full bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-500 text-xs font-bold leading-none shrink-0 group-hover:bg-indigo-100 transition-colors">
                      {chat.name.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-zinc-800 truncate">{chat.name}</p>
                      <p className="text-[10px] text-zinc-400 truncate">{chat.isGroup ? "Group Chat" : "Direct Message"}</p>
                    </div>
                    <ChevronLeft size={14} className="text-zinc-300 group-hover:text-indigo-500 rotate-180 transition-all" />
                  </button>
                ))}
              </div>
              
              <button 
                onClick={() => { setShowForwardDialog(false); setMessageToForward(null); }}
                className="mt-4 w-full py-2.5 border border-zinc-200 hover:bg-zinc-50 text-zinc-650 font-extrabold transition-colors rounded-xl text-xs"
              >
                Cancel
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-Viewport Media Carousel Modal — Smooth horizontal drag carousel + silky swipe-down dismiss on images & videos */}
      {overlayMessage && (() => {
        const slides = previewItems.length > 0 ? previewItems : [overlayMessage];
        const safeActiveIdx = Math.max(0, Math.min(slides.length - 1, previewIndex));
        const backdropAlpha = isDismissingPreview
          ? 0
          : Math.max(0.18, 1 - Math.abs(previewDragY) / 380);
        const mediaOpacity = isDismissingPreview
          ? 0
          : Math.max(0.4, 1 - Math.abs(previewDragY) / 560);
        const dismissScale = isDismissingPreview
          ? 0.82
          : Math.max(0.84, 1 - previewDragY / 1000);
        return (
          <div
            className="absolute inset-0 z-[115] flex flex-col select-none touch-none overflow-hidden"
            style={{
              backgroundColor: isAppDark
                ? `rgba(0, 0, 0, ${backdropAlpha})`
                : `rgba(250, 250, 250, ${backdropAlpha})`,
              transition: isPreviewDragging ? 'none' : 'background-color 260ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            onPointerDown={(e) => {
              if (isDismissingPreview) return;
              if ((e.target as HTMLElement)?.closest('button, [role="slider"], input')) return;
              previewTouchStartRef.current = { x: e.clientX, y: e.clientY };
              previewGestureAxisRef.current = null;
              setIsPreviewDragging(true);
            }}
            onPointerMove={(e) => {
              if (isDismissingPreview) return;
              const start = previewTouchStartRef.current;
              if (!start) return;
              const dx = e.clientX - start.x;
              const dy = e.clientY - start.y;

              if (!previewGestureAxisRef.current && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
                previewGestureAxisRef.current = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
              }

              if (previewGestureAxisRef.current === 'y') {
                setPreviewDragY(Math.max(0, dy));
                setPreviewDragX(0);
              } else if (previewGestureAxisRef.current === 'x') {
                const atStart = safeActiveIdx === 0 && dx > 0;
                const atEnd = safeActiveIdx === slides.length - 1 && dx < 0;
                setPreviewDragX(atStart || atEnd ? dx * 0.28 : dx);
                setPreviewDragY(0);
              }
            }}
            onPointerUp={() => {
              if (isDismissingPreview) return;
              const dx = previewDragX;
              const dy = previewDragY;
              const axis = previewGestureAxisRef.current;
              previewTouchStartRef.current = null;
              previewGestureAxisRef.current = null;
              setIsPreviewDragging(false);

              if (axis === 'y' && dy > 85) {
                triggerHaptic('light');
                setIsDismissingPreview(true);
                setPreviewDragX(0);
                setPreviewDragY(Math.max(window.innerHeight * 0.85, 720));
                if (previewDismissTimerRef.current) {
                  window.clearTimeout(previewDismissTimerRef.current);
                }
                previewDismissTimerRef.current = window.setTimeout(() => {
                  setOverlayMessage(null);
                  setIsDismissingPreview(false);
                  setPreviewDragX(0);
                  setPreviewDragY(0);
                  previewDismissTimerRef.current = null;
                }, 250);
                return;
              }

              setPreviewDragX(0);
              setPreviewDragY(0);

              if (axis === 'x' && dx < -50 && slides.length > 1 && safeActiveIdx < slides.length - 1) {
                const nextIdx = safeActiveIdx + 1;
                setPreviewIndex(nextIdx);
                setOverlayMessage(slides[nextIdx]);
              } else if (axis === 'x' && dx > 50 && slides.length > 1 && safeActiveIdx > 0) {
                const prevIdx = safeActiveIdx - 1;
                setPreviewIndex(prevIdx);
                setOverlayMessage(slides[prevIdx]);
              }
            }}
            onPointerCancel={() => {
              if (isDismissingPreview) return;
              previewTouchStartRef.current = null;
              previewGestureAxisRef.current = null;
              setIsPreviewDragging(false);
              setPreviewDragX(0);
              setPreviewDragY(0);
            }}
          >
            {/* Minimal Floating Top Bar — fades out smoothly when dragging/dismissing */}
            <div
              className="absolute top-0 left-0 right-0 z-[102] flex flex-col items-center px-3 pt-2 pb-2.5 bg-gradient-to-b from-white/75 via-white/30 to-transparent dark:from-black/75 dark:via-black/30 dark:to-transparent pointer-events-none"
              style={{
                opacity: isDismissingPreview ? 0 : Math.max(0, 1 - previewDragY / 180),
                transition: isPreviewDragging ? 'none' : 'opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <div className="w-10 h-1 rounded-full bg-zinc-400/70 dark:bg-white/40 mb-2" />
              <div className="w-full flex items-center justify-between">
                <div className="w-[44px]" />

                {slides.length > 1 ? (
                  <span className="text-xs font-semibold tabular-nums text-zinc-900 dark:text-white bg-white/80 dark:bg-black/50 border border-black/10 dark:border-white/15 px-3 py-1.5 rounded-full backdrop-blur-md shadow-sm">
                    {safeActiveIdx + 1} / {slides.length}
                  </span>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={() => handleDownloadPreviewItem(slides[safeActiveIdx])}
                  disabled={isDownloadingPreview || !slides[safeActiveIdx]?.mediaUrl}
                  aria-label="Download media"
                  title="Download"
                  className="pointer-events-auto min-w-[44px] min-h-[44px] rounded-full bg-white/80 dark:bg-black/50 hover:bg-white dark:hover:bg-black/70 text-zinc-900 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-md flex items-center justify-center shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDownloadingPreview ? (
                    <LoaderCircle size={19} className="animate-spin text-[#00A884]" />
                  ) : (
                    <Download size={20} />
                  )}
                </button>
              </div>
            </div>

            {/* Smooth Manual Sliding Carousel Track */}
            <div className="flex-1 min-h-0 w-full overflow-hidden">
              <div
                className="flex h-full w-full will-change-transform"
                style={{
                  opacity: mediaOpacity,
                  transform: `translate3d(calc(-${safeActiveIdx * 100}% + ${previewDragX}px), ${previewDragY}px, 0) scale(${dismissScale})`,
                  transition: isPreviewDragging
                    ? 'none'
                    : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {slides.map((item, idx) => {
                  const shouldRender = Math.abs(idx - safeActiveIdx) <= 1;
                  const isActiveSlide = idx === safeActiveIdx;
                  return (
                    <div
                      key={`${item.mediaUrl || item.fileName || 'slide'}-${idx}`}
                      className="w-full h-full shrink-0 flex items-center justify-center px-0 overflow-hidden"
                    >
                      {!shouldRender ? null : item.type === 'image' && item.mediaUrl ? (
                        <AuthImage
                          src={item.mediaUrl}
                          fileName={item.fileName}
                          priority={isActiveSlide ? FilePriority.CRITICAL : FilePriority.NORMAL}
                          scope={activeChat?.id ? `chat:${activeChat.id}` : undefined}
                          alt="Image preview"
                          className="w-full h-full object-contain pointer-events-none"
                        />
                      ) : item.type === 'video' && item.mediaUrl ? (
                        <WhatsAppVideoPlayer
                          src={item.mediaUrl}
                          fileName={item.fileName}
                          contentType={item.contentType}
                          priority={isActiveSlide ? FilePriority.CRITICAL : FilePriority.NORMAL}
                          scope={activeChat?.id ? `chat:${activeChat.id}` : undefined}
                          autoPlay={isActiveSlide}
                          isActive={isActiveSlide}
                          allowParentSwipe
                          className="w-full h-full"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-5">
                          <FileTypeDisplay
                            fileName={item.fileName || 'Document'}
                            contentType={item.contentType}
                            fileSize={item.fileSize}
                          />
                          {item.mediaUrl && (
                            <button
                              type="button"
                              onClick={() => handleDownloadPreviewItem(item)}
                              disabled={isDownloadingPreview}
                              className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#00A884] hover:bg-[#019676] text-white text-sm font-semibold flex items-center gap-2 shadow-md transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {isDownloadingPreview ? (
                                <LoaderCircle size={16} className="animate-spin" />
                              ) : (
                                <Download size={16} />
                              )}
                              <span>Download</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
        </>
      )}

      {/* Hidden audio players rendered for the entire connected call (even when minimized!) */}
      {callState === 'connected' && activeCall && (
        <div className="hidden" aria-hidden="true">
          {(Object.entries(remoteStreams) as Array<[string, MediaStream]>).map(([pIdStr, stream]) => {
            const pId = Number(pIdStr);
            if (pId === Number(currentUserId)) return null;
            const audioTracks = stream ? stream.getAudioTracks().filter((t) => t.readyState === 'live') : [];
            if (audioTracks.length === 0) return null;
            const trackKey = audioTracks.map((t) => t.id).sort().join(',');
            let cached = remoteAudioStreamCacheRef.current[pId];
            if (!cached || cached.key !== trackKey) {
              cached = { key: trackKey, stream: new MediaStream(audioTracks) };
              remoteAudioStreamCacheRef.current[pId] = cached;
            }
            const audioOnlyStream = cached.stream;
            return (
              <audio
                key={pId}
                ref={(el) => {
                  if (!el) {
                    const prevEl = remoteAudioRefs.current[pId];
                    if (prevEl) {
                      try {
                        prevEl.pause();
                        prevEl.srcObject = null;
                      } catch {}
                    }
                    delete remoteAudioRefs.current[pId];
                    return;
                  }
                  remoteAudioRefs.current[pId] = el;
                  if (el.srcObject !== audioOnlyStream) {
                    el.srcObject = audioOnlyStream;
                    el.play()
                      .then(() => {
                        if (liveKitRoomRef.current?.canPlaybackAudio !== false) {
                          setIsAudioPlaybackBlocked(false);
                        }
                      })
                      .catch((err) => {
                        if (err?.name === 'NotAllowedError') {
                          setIsAudioPlaybackBlocked(true);
                        }
                      });
                  }
                  el.muted = isSpeakerMuted;
                }}
                autoPlay
                playsInline
              />
            );
          })}
        </div>
      )}

      {/* Premium Full-Screen WhatsApp-style Calling Overlay */}
      <AnimatePresence>
        {callState !== 'idle' && activeCall && !isCallMinimized && (() => {
          const callChatId = activeCall.chatId || activeCall.ChatId;
          const matchingCallChat = callChatId
            ? localChatList.find(c => Number(c.id) === Number(callChatId))
            : undefined;
          const isGroupCall = matchingCallChat
            ? Boolean(matchingCallChat.isGroup)
            : Boolean(activeCall.isGroup || activeCall.IsGroup);
          const isVideoCallType = isVideoCallFlag(activeCall);
          const hasAnyRemoteVideo =
            (Object.values(remoteVideoTracks) as Array<Track | null>).some(
              (t) => Boolean(t && t.mediaStreamTrack?.readyState !== 'ended')
            ) ||
            (Object.values(remoteStreams) as MediaStream[]).some(
              (s: MediaStream) => s && s.getVideoTracks().some((t) => t.readyState === 'live')
            );
          const isOtherSharing = (activeCall.participants || []).some(
            (p: any) =>
              Number(p.personId || p.PersonId || p.id || p.Id) !== Number(currentUserId) &&
              Boolean(p.isSharing || p.IsSharing)
          );
          const isVideoMode = isVideoCallType || isScreenSharing || hasAnyRemoteVideo || isOtherSharing;
          const isFullScreenOneToOneVideo = callState === 'connected' && !isGroupCall && isVideoMode;
          const showChatThemeBackdrop = !isVideoMode;
          const isReconnecting =
            liveKitConnectionState === ConnectionState.Reconnecting ||
            liveKitConnectionState === ConnectionState.SignalReconnecting ||
            liveKitPoorConnection;

          // Build deduplicated participant tile data with smart track-to-user correlation
          const groupTileParticipants: GroupCallParticipantTileData[] = (() => {
            if (!isGroupCall) return [];
            const myId = Number(currentUserId);
            const isSyntheticId = (id: number) => id >= 900000 && id < 1000000;
            const isGenericLabel = (val?: string) =>
              !val || /^(participant|user|guest)[\s_-]*\d*$/i.test(String(val).trim());

            const rawParticipants: any[] = activeCall.participants || [];
            const trackKeySet = new Set<number>([
              ...Object.keys(remoteStreams).map(Number),
              ...Object.keys(remoteVideoTracks).map(Number),
              ...Object.keys(remoteAudioTracks).map(Number),
            ]);
            const allTrackKeys = Array.from(trackKeySet).filter((k) => k > 0 && k !== myId);

            // Split real roster entries from synthetic/phantom entries
            const rosterById = new Map<number, any>();
            for (const rawP of rawParticipants) {
              const pId = Number(rawP.personId || rawP.PersonId || rawP.id || rawP.Id || 0);
              if (!pId || pId === myId || rosterById.has(pId)) continue;
              const pStatus = rawP.status !== undefined ? rawP.status : rawP.Status;
              const hasDirectTrack = trackKeySet.has(pId);
              if (pStatus === 1 || pStatus === 'Connected' || hasDirectTrack) {
                rosterById.set(pId, rawP);
              }
            }

            const realRosterIds = Array.from(rosterById.keys()).filter((id) => !isSyntheticId(id));
            // Assign trackKey -> rosterPersonId
            const assignedTrackKeys = new Set<number>();
            const trackKeyForRosterId = new Map<number, number>();

            // Pass 1: Direct exact personId match
            for (const rid of realRosterIds) {
              if (trackKeySet.has(rid)) {
                trackKeyForRosterId.set(rid, rid);
                assignedTrackKeys.add(rid);
              }
            }

            // Unmatched live tracks & unmatched real roster members
            const unmatchedTracks = allTrackKeys.filter((k) => !assignedTrackKeys.has(k));
            const unmatchedRoster = realRosterIds.filter((rid) => !trackKeyForRosterId.has(rid));

            // Pass 2: Match by LiveKit metadata identity/name similarity
            for (const tk of [...unmatchedTracks]) {
              const meta = liveKitRemoteMetaByPersonId[tk];
              const tkName = String(meta?.name || rosterById.get(tk)?.name || rosterById.get(tk)?.Name || '').trim().toLowerCase();
              const tkIdent = String(meta?.identity || rosterById.get(tk)?.identity || '').trim().toLowerCase();

              const matchedIdx = unmatchedRoster.findIndex((rid) => {
                const rawP = rosterById.get(rid);
                const personDetails = availablePersons.find((ap) => Number(ap.id || ap.Id) === rid);
                const fullName = String(
                  personDetails?.name || personDetails?.Name || rawP?.name || rawP?.Name || ''
                ).trim().toLowerCase();
                const storedIdent = String(rawP?.identity || '').trim().toLowerCase();
                if (tkIdent && storedIdent && tkIdent === storedIdent) return true;
                if (tkName && !isGenericLabel(tkName) && fullName && !isGenericLabel(fullName)) {
                  return fullName === tkName || fullName.includes(tkName) || tkName.includes(fullName.split(/\s+/)[0]);
                }
                return false;
              });

              if (matchedIdx >= 0) {
                const targetRid = unmatchedRoster.splice(matchedIdx, 1)[0];
                trackKeyForRosterId.set(targetRid, tk);
                assignedTrackKeys.add(tk);
                const removeTkIdx = unmatchedTracks.indexOf(tk);
                if (removeTkIdx >= 0) unmatchedTracks.splice(removeTkIdx, 1);
              }
            }

            // Pass 3: Pair generic labels ("Participant 1", "Participant 2") deterministically with unmatched connected roster entries
            const sortedUnmatchedTracks = [...unmatchedTracks].sort((a, b) => {
              const labelA = String(liveKitRemoteMetaByPersonId[a]?.name || liveKitRemoteMetaByPersonId[a]?.identity || '');
              const labelB = String(liveKitRemoteMetaByPersonId[b]?.name || liveKitRemoteMetaByPersonId[b]?.identity || '');
              const numA = labelA.match(/(\d+)/)?.[1];
              const numB = labelB.match(/(\d+)/)?.[1];
              if (numA && numB) return Number(numA) - Number(numB);
              return a - b;
            });
            for (const tk of sortedUnmatchedTracks) {
              if (unmatchedRoster.length === 0) break;
              const targetRid = unmatchedRoster.shift()!;
              trackKeyForRosterId.set(targetRid, tk);
              assignedTrackKeys.add(tk);
            }

            const list: GroupCallParticipantTileData[] = [];

            // Push all real roster participants with their correlated tracks
            for (const rid of realRosterIds) {
              const rawP = rosterById.get(rid);
              const tk = trackKeyForRosterId.get(rid);
              const pStatus = rawP?.status !== undefined ? rawP.status : rawP?.Status;
              const vTrack = tk !== undefined ? (remoteVideoTracks[tk] ?? null) : null;
              const aTrack = tk !== undefined ? (remoteAudioTracks[tk] ?? null) : null;
              const rStream = tk !== undefined ? remoteStreams[tk] : undefined;
              const rLevels = tk !== undefined ? remoteAudioLevels[tk] : undefined;
              const hasLiveTrack = Boolean(vTrack || aTrack || rStream);

              const personDetails = availablePersons.find((ap) => Number(ap.id || ap.Id) === rid);
              const pName =
                personDetails?.name || personDetails?.Name || rawP?.name || rawP?.Name || `User ${rid}`;
              const pImg =
                personDetails?.imageUrl ||
                personDetails?.ImageUrl ||
                rawP?.profileImageUrl ||
                rawP?.ProfileImageUrl;
              const isParticipantMuted = Boolean(
                rawP?.isMuted !== undefined ? rawP.isMuted : rawP?.IsMuted
              );
              const isParticipantCameraEnabled =
                rawP?.isCameraEnabled !== undefined
                  ? Boolean(rawP.isCameraEnabled)
                  : rawP?.IsCameraEnabled !== undefined
                  ? Boolean(rawP.IsCameraEnabled)
                  : true;
              const statusText =
                pStatus === 0 || pStatus === 'Ringing'
                  ? 'Calling...'
                  : hasLiveTrack
                  ? 'Joined'
                  : 'Connecting...';

              list.push({
                personId: rid,
                name: pName,
                imageUrl: pImg,
                isMe: false,
                statusText,
                isConnected: true,
                isMuted: isParticipantMuted,
                isCameraEnabled: Boolean(vTrack) || isParticipantCameraEnabled,
                videoTrack: vTrack,
                audioTrack: aTrack,
                stream: rStream,
                fallbackAudioLevels: rLevels,
              });
            }

            // Include any leftover live tracks that truly couldn't be correlated to any roster member
            for (const tk of allTrackKeys) {
              if (assignedTrackKeys.has(tk)) continue;
              const meta = liveKitRemoteMetaByPersonId[tk];
              const rawP = rosterById.get(tk);
              const personDetails = availablePersons.find((ap) => Number(ap.id || ap.Id) === tk);
              const pName =
                personDetails?.name ||
                personDetails?.Name ||
                meta?.name ||
                rawP?.name ||
                rawP?.Name ||
                `Participant ${list.length + 1}`;
              const pImg =
                personDetails?.imageUrl ||
                personDetails?.ImageUrl ||
                rawP?.profileImageUrl ||
                rawP?.ProfileImageUrl;
              list.push({
                personId: tk,
                name: pName,
                imageUrl: pImg,
                isMe: false,
                statusText: 'Joined',
                isConnected: true,
                isMuted: false,
                isCameraEnabled: Boolean(remoteVideoTracks[tk]),
                videoTrack: remoteVideoTracks[tk] ?? null,
                audioTrack: remoteAudioTracks[tk] ?? null,
                stream: remoteStreams[tk],
                fallbackAudioLevels: remoteAudioLevels[tk],
              });
            }

            // Include local user tile for group video calls (never for audio calls)
            if (isVideoMode) {
              const myPerson = availablePersons.find(
                (ap) => Number(ap.id || ap.Id) === myId
              );
              const myImg =
                myPerson?.imageUrl ||
                myPerson?.ImageUrl ||
                myPerson?.profileImageUrl ||
                myPerson?.ProfileImageUrl ||
                localStorage.getItem('profile_image_url') ||
                '';
              list.push({
                personId: myId || -1,
                name: 'You',
                imageUrl: myImg,
                isMe: true,
                statusText: isCameraEnabled ? 'Camera On' : 'Camera Off',
                isConnected: true,
                isMuted,
                isCameraEnabled,
                videoTrack: localVideoTrack,
                audioTrack: null,
                stream: localStream ?? undefined,
                localAnalyserData: audioAnalyserData,
              });
            }

            return list;
          })();
          const localRenderedInGroupGrid = isGroupCall && isVideoMode;
          const callGroupChat = matchingCallChat || localChatList.find((c) => Number(c.id) === Number(callChatId));
          const callGroupName =
            callGroupChat?.name ||
            callGroupChat?.Name ||
            activeCall.groupName ||
            activeCall.GroupName ||
            activeCall.chatName ||
            activeCall.ChatName ||
            'Secure Group Call';
          const callGroupImg =
            callGroupChat?.imageUrl ||
            callGroupChat?.ImageUrl ||
            activeCall.imageUrl ||
            activeCall.ImageUrl ||
            '';

          const canAcceptIncoming =
            Number(activeCall?.callerPersonId || activeCall?.CallerPersonId) !== Number(currentUserId);
          const handleIncomingPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
            if (callState !== 'ringing_incoming') return;
            incomingSwipeStartRef.current = { x: e.clientX, y: e.clientY };
            incomingSwipeTriggeredRef.current = false;
          };
          const handleIncomingPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
            if (callState !== 'ringing_incoming' || !incomingSwipeStartRef.current) return;
            const dx = e.clientX - incomingSwipeStartRef.current.x;
            const dy = Math.abs(e.clientY - incomingSwipeStartRef.current.y);
            if (dy > Math.abs(dx) && Math.abs(dx) < 16) return;
            const clamped = Math.max(-150, Math.min(canAcceptIncoming ? 150 : 0, dx));
            setIncomingSwipeX(clamped);
          };
          const handleIncomingPointerEnd = () => {
            if (callState !== 'ringing_incoming' || !incomingSwipeStartRef.current) return;
            const dx = incomingSwipeX;
            incomingSwipeStartRef.current = null;
            setIncomingSwipeX(0);
            if (dx >= 90 && canAcceptIncoming) {
              incomingSwipeTriggeredRef.current = true;
              void handleAcceptCall();
            } else if (dx <= -90) {
              incomingSwipeTriggeredRef.current = true;
              void handleRejectCall();
            }
          };

          return (
          <motion.div
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            onClick={handleCallSurfaceTap}
            onPointerDown={handleIncomingPointerDown}
            onPointerMove={handleIncomingPointerMove}
            onPointerUp={handleIncomingPointerEnd}
            onPointerCancel={handleIncomingPointerEnd}
            className="fixed inset-0 z-[250] bg-zinc-950 text-white flex flex-col justify-between overflow-hidden select-none touch-pan-y"
          >
            {/* Minimize button */}
            <button
              onClick={() => {
                triggerHaptic('light');
                setIsCallMinimized(true);
              }}
              className="absolute top-4 left-4 z-[270] p-2.5 bg-black/40 hover:bg-black/60 active:scale-95 text-white rounded-xl backdrop-blur-md transition-all border border-white/15 flex items-center justify-center cursor-pointer"
              title="Minimize Call"
            >
              <ChevronDown size={18} />
            </button>

            {/* Incoming video call live front-camera background */}
            {callState === 'ringing_incoming' && isVideoCallType && (
              <>
                <video
                  ref={(el) => {
                    incomingVideoPreviewRef.current = el;
                    if (el && incomingVideoPreviewStreamRef.current && el.srcObject !== incomingVideoPreviewStreamRef.current) {
                      el.srcObject = incomingVideoPreviewStreamRef.current;
                      el.play().catch(() => {});
                    }
                  }}
                  autoPlay
                  playsInline
                  muted
                  className={`fixed inset-0 z-0 w-full h-full object-cover scale-x-[-1] pointer-events-none transition-opacity duration-300 ${
                    hasIncomingVideoPreview ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                {hasIncomingVideoPreview && (
                  <div className="fixed inset-0 z-0 bg-gradient-to-b from-black/60 via-black/35 to-black/75 pointer-events-none" />
                )}
              </>
            )}

            {/* Swipe edge glow hints for incoming call accept/decline */}
            {callState === 'ringing_incoming' && incomingSwipeX !== 0 && (
              <div
                aria-hidden="true"
                className="fixed inset-0 z-[255] pointer-events-none transition-opacity"
                style={{
                  background:
                    incomingSwipeX > 0
                      ? `linear-gradient(to left, rgba(16, 185, 129, ${Math.min(0.45, incomingSwipeX / 220)}), transparent 55%)`
                      : `linear-gradient(to right, rgba(225, 29, 72, ${Math.min(0.45, Math.abs(incomingSwipeX) / 220)}), transparent 55%)`,
                }}
              />
            )}

            {/* Chat theme wallpaper backdrop for ALL audio calls (group & non-group), dark gradient for video calls */}
            {showChatThemeBackdrop ? (
              <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden" style={callChatBgStyle}>
                {resolvedCallTheme.showDoodle && (
                  <div
                    className="absolute inset-0 opacity-[0.28] dark:opacity-[0.12] dark:invert pointer-events-none"
                    style={{
                      backgroundImage: DOODLE_BG_DATA_URL,
                      backgroundSize: '200px',
                    }}
                  />
                )}
                {resolvedCallTheme.wallpaperDim > 0 && (
                  <div
                    className="absolute inset-0 bg-black pointer-events-none"
                    style={{ opacity: resolvedCallTheme.wallpaperDim }}
                  />
                )}
                {/* Adaptive vignette scrim preserves chat theme colors while ensuring crisp call controls & text contrast */}
                <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/30 to-black/65 pointer-events-none" />
              </div>
            ) : !isFullScreenOneToOneVideo && !(callState === 'ringing_incoming' && isVideoCallType && hasIncomingVideoPreview) ? (
              <div className="absolute inset-0 z-0 bg-gradient-to-b from-zinc-900/60 via-zinc-950 to-black pointer-events-none" />
            ) : null}
            
            {/* Secure end-to-end encryption tag / reconnecting indicator */}
            <div className="absolute top-4 left-0 right-0 flex justify-center z-[260] pointer-events-none">
              {isReconnecting ? (
                <span className="bg-amber-950/75 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest text-amber-300 flex items-center gap-1.5 border border-amber-500/40">
                  <LoaderCircle size={12} className="animate-spin" />
                  {liveKitConnectionState === ConnectionState.Reconnecting ||
                  liveKitConnectionState === ConnectionState.SignalReconnecting
                    ? 'Reconnecting...'
                    : 'Poor connection...'}
                </span>
              ) : (
                <span className="bg-black/40 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest text-emerald-400 flex items-center gap-1.5 border border-white/10">
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-ping"></span>
                  End-To-End Encrypted
                </span>
              )}
            </div>

            {/* FULL-SCREEN 1-ON-1 CONNECTED REMOTE CAMERA LAYER */}
            {isFullScreenOneToOneVideo && (() => {
              const partner = activeCall.participants?.find((p: any) => {
                const pId = p.personId || p.PersonId || p.id || p.Id;
                return Number(pId) !== Number(currentUserId);
              });
              const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id || 0;
              const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
              const pName = personDetails?.name || personDetails?.Name || partner?.name || partner?.Name || activeChat?.name || "Secure Contact";
              const pImg = activeCall.imageUrl || activeCall.ImageUrl || personDetails?.imageUrl || personDetails?.ImageUrl || partner?.profileImageUrl || partner?.ProfileImageUrl;
              const rTrack =
                remoteVideoTracks[Number(partnerId)] ||
                ((Object.values(remoteVideoTracks) as Array<Track | null>).find(
                  (t) => Boolean(t && t.mediaStreamTrack?.readyState !== 'ended')
                ) ?? null);
              const rStream = remoteStreams[Number(partnerId)] || (Object.values(remoteStreams) as MediaStream[])[0];
              const isParticipantCameraEnabled = partner ? (partner.isCameraEnabled !== undefined ? partner.isCameraEnabled : (partner.IsCameraEnabled !== undefined ? partner.IsCameraEnabled : true)) : true;
              const hasRemoteVideoTrack =
                Boolean(rTrack && rTrack.mediaStreamTrack?.readyState !== 'ended') ||
                Boolean(rStream && rStream.getVideoTracks().some(t => t.readyState === 'live'));
              const showVideo = hasRemoteVideoTrack;
              const pStatus = partner ? (partner.status !== undefined ? partner.status : partner.Status) : 1;

              return (
                <>
                  <div className="fixed inset-0 z-0 w-full h-full bg-black flex items-center justify-center overflow-hidden">
                    {showVideo ? (
                      <LiveKitTrackVideo
                        track={rTrack}
                        fallbackStream={rStream}
                        muted={true}
                        className="w-full h-full object-cover"
                        videoRefCallback={(el) => {
                          const targetKey = Number(partnerId);
                          if (!el) {
                            delete remoteVideoRefs.current[targetKey];
                            return;
                          }
                          remoteVideoRefs.current[targetKey] = el;
                        }}
                      />
                    ) : (
                      <div className="flex flex-col items-center text-center text-zinc-500 gap-4">
                        <div className="w-24 h-24 bg-zinc-800 border-2 border-emerald-500/30 rounded-full flex items-center justify-center text-4xl font-black overflow-hidden shadow-2xl">
                          {pImg ? (
                            <AuthImage src={pImg} alt={pName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<span>{pName.charAt(0).toUpperCase()}</span>} />
                          ) : (
                            pName.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="flex flex-col gap-1">
                          <p className="text-base font-black text-white">{pName}</p>
                          <span className="text-[11px] uppercase tracking-widest text-zinc-400 font-bold flex items-center justify-center gap-2">
                            {!isParticipantCameraEnabled ? (
                              "Camera Disabled"
                            ) : (
                              <>
                                <LoaderCircle className="animate-spin text-emerald-500" size={13} />
                                {pStatus === 0 || pStatus === "Ringing" ? "Calling..." : "Connecting stream..."}
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                    )}
                    {/* Top scrim for overlaid caller name & timer */}
                    <div className="absolute top-0 left-0 right-0 h-36 bg-gradient-to-b from-black/80 via-black/35 to-transparent pointer-events-none" />
                  </div>

                  {/* Centered Partner Header Card with User Image + Timer (above top-left local PiP overlay) */}
                  <div className="absolute top-12 left-16 right-16 z-[260] flex items-center justify-center pointer-events-none select-none">
                    <div className="flex flex-col items-center text-center">
                      <div className="flex items-center gap-2 bg-black/50 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/15 shadow-lg">
                        <div className="w-6 h-6 rounded-full overflow-hidden border border-white/30 shrink-0 bg-zinc-800 flex items-center justify-center text-[10px] font-bold">
                          {pImg ? (
                            <AuthImage src={pImg} alt={pName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<span>{pName.charAt(0).toUpperCase()}</span>} />
                          ) : (
                            <span>{pName.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <h2 className="text-sm sm:text-base font-black text-white leading-tight drop-shadow-md tracking-tight truncate max-w-[180px] sm:max-w-xs">
                          {pName}
                        </h2>
                      </div>
                      <span className="text-zinc-200 font-mono text-xs mt-1.5 leading-none drop-shadow-md font-bold tabular-nums">
                        {formatCallDuration(callDuration)}
                      </span>
                    </div>
                  </div>
                </>
              );
            })()}

            {/* MAIN RINGING / CONNECTED CONTENT AREA */}
            <div className={`flex-1 flex flex-col items-center justify-center ${isFullScreenOneToOneVideo ? 'z-20 pointer-events-none' : 'pt-24 px-6 z-10'}`}>
              
              {/* Outgoing Call Ringing View */}
              {callState === 'ringing_outgoing' && (
                <div className="flex flex-col items-center text-center w-full">
                  {/* WhatsApp-style live video background if video call */}
                  {isVideoCallType && (localVideoTrack || localStream) && (
                    <div className="absolute inset-0 z-0 bg-black overflow-hidden">
                      <LiveKitTrackVideo
                        track={localVideoTrack}
                        fallbackStream={localStream}
                        muted={true}
                        className="w-full h-full object-cover scale-x-[-1] opacity-60"
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/80" />
                    </div>
                  )}

                  <div className="relative mb-8 z-10">
                    <motion.div
                      animate={{ scale: [1, 1.3, 1] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="absolute inset-0 bg-emerald-500/20 rounded-full blur-xl"
                    />
                    <div className="w-32 h-32 bg-zinc-800 border-2 border-emerald-500 rounded-full flex items-center justify-center text-5xl font-black shadow-2xl overflow-hidden">
                      {(() => {
                        if (isGroupCall) {
                          const foundChat = localChatList.find(c => String(c.id) === String(activeCall.chatId || activeCall.ChatId));
                          const chatImg = foundChat?.imageUrl || foundChat?.ImageUrl || activeCall.imageUrl || activeCall.ImageUrl;
                          const displayName = foundChat?.name || activeCall.chatName || activeCall.ChatName || 'Secure Group';
                          return chatImg ? (
                            <AuthImage src={chatImg} alt={displayName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<Users size={48} className="text-emerald-400" />} />
                          ) : (
                            <Users size={48} className="text-emerald-400" />
                          );
                        } else {
                          const partner = activeCall.participants?.find((p: any) => {
                            const pId = p.personId || p.PersonId || p.id || p.Id;
                            return Number(pId) !== Number(currentUserId);
                          });
                          const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                          const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                          const partnerImg = activeCall.imageUrl || activeCall.ImageUrl || partner?.profileImageUrl || partner?.ProfileImageUrl || personDetails?.imageUrl || personDetails?.ImageUrl;
                          const partnerName = personDetails?.name || personDetails?.Name || activeChat?.name || "Secure Contact";
                          return partnerImg ? (
                            <AuthImage src={partnerImg} alt={partnerName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<span>{partnerName.charAt(0).toUpperCase()}</span>} />
                          ) : (
                            partnerName.charAt(0).toUpperCase()
                          );
                        }
                      })()}
                    </div>
                  </div>
                  <h2 className="text-2xl font-black tracking-wide text-white drop-shadow-md z-10">
                    {(() => {
                      if (isGroupCall) {
                        const foundChat = localChatList.find(c => String(c.id) === String(activeCall.chatId || activeCall.ChatId));
                        return foundChat?.name || activeCall.chatName || activeCall.ChatName || 'Secure Group';
                      } else {
                        const partner = activeCall.participants?.find((p: any) => {
                          const pId = p.personId || p.PersonId || p.id || p.Id;
                          return Number(pId) !== Number(currentUserId);
                        });
                        const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                        const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                        return personDetails?.name || personDetails?.Name || activeChat?.name || "Secure Contact";
                      }
                    })()}
                  </h2>
                  
                  {/* WhatsApp-style Group Participants avatars layout on calling */}
                  {isGroupCall && (
                    <div className="mt-8 flex flex-col items-center gap-3 z-10">
                      <p className="text-xs text-zinc-400 font-bold uppercase tracking-wider">Group Call Participants</p>
                      <div className="flex -space-x-3 overflow-hidden p-1">
                        {(activeCall.participants || []).map((p: any) => {
                          const pId = p.personId || p.PersonId || p.id || p.Id;
                          if (Number(pId) === Number(currentUserId)) return null;
                          const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(pId));
                          const pName = personDetails?.name || personDetails?.Name || `User ${pId}`;
                          const pImg = personDetails?.imageUrl || personDetails?.ImageUrl || p.profileImageUrl || p.ProfileImageUrl;
                          return (
                            <div key={pId} className="w-10 h-10 rounded-full border-2 border-zinc-950 bg-zinc-800 flex items-center justify-center overflow-hidden font-bold text-xs" title={pName}>
                              {pImg ? (
                                <AuthImage src={pImg} alt={pName} className="w-full h-full object-cover" priority={FilePriority.LOW} fallback={<span>{pName.charAt(0).toUpperCase()}</span>} />
                              ) : (
                                pName.charAt(0).toUpperCase()
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Incoming Call Ringing View */}
              {callState === 'ringing_incoming' && (
                <div className="flex flex-col items-center text-center">
                  <div className="relative mb-8">
                    <motion.div
                      animate={{ scale: [1, 1.4, 1] }}
                      transition={{ duration: 1.5, repeat: Infinity }}
                      className="absolute inset-0 bg-indigo-500/30 rounded-full blur-2xl"
                    />
                    <div className="w-32 h-32 bg-zinc-800 border-2 border-indigo-500 rounded-full flex items-center justify-center text-5xl font-black shadow-2xl overflow-hidden">
                      {(() => {
                        if (isGroupCall) {
                          // Group call avatar
                          const foundChat = localChatList.find(c => String(c.id) === String(activeCall.chatId || activeCall.ChatId));
                          const chatImg = foundChat?.imageUrl || foundChat?.ImageUrl || activeCall.imageUrl || activeCall.ImageUrl;
                          const displayName = foundChat?.name || activeCall.chatName || activeCall.ChatName || 'Secure Group';
                          return chatImg ? (
                            <AuthImage src={chatImg} alt={displayName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<Users size={48} className="text-indigo-400" />} />
                          ) : (
                            <Users size={48} className="text-indigo-400" />
                          );
                        } else {
                          // Direct call avatar
                          const partner = activeCall.participants?.find((p: any) => {
                            const pId = p.personId || p.PersonId || p.id || p.Id;
                            return Number(pId) !== Number(currentUserId);
                          });
                          const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                          const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                          const partnerImg = activeCall.imageUrl || activeCall.ImageUrl || partner?.profileImageUrl || partner?.ProfileImageUrl || personDetails?.imageUrl || personDetails?.ImageUrl;
                          const partnerName = personDetails?.name || personDetails?.Name || activeChat?.name || "Secure Contact";
                          return partnerImg ? (
                            <AuthImage src={partnerImg} alt={partnerName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<span>{partnerName.charAt(0).toUpperCase()}</span>} />
                          ) : (
                            partnerName.charAt(0).toUpperCase()
                          );
                        }
                      })()}
                    </div>
                  </div>
                  <h2 className="text-2xl font-black tracking-wide text-white drop-shadow-md">
                    {(() => {
                      if (isGroupCall) {
                        const foundChat = localChatList.find(c => String(c.id) === String(activeCall.chatId || activeCall.ChatId));
                        return foundChat?.name || activeCall.chatName || activeCall.ChatName || 'Secure Group';
                      } else {
                        const partner = activeCall.participants?.find((p: any) => {
                          const pId = p.personId || p.PersonId || p.id || p.Id;
                          return Number(pId) !== Number(currentUserId);
                        });
                        const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                        const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                        return personDetails?.name || personDetails?.Name || activeChat?.name || "Secure Contact";
                      }
                    })()}
                  </h2>
                  
                  {/* Subtitle with caller name for group calls */}
                  {isGroupCall && (
                    <p className="text-zinc-400 text-sm mt-1 font-semibold">
                      Started by {(() => {
                        const callerId = activeCall.callerPersonId || activeCall.CallerPersonId;
                        const callerDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(callerId));
                        return callerDetails?.name || callerDetails?.Name || activeCall.callerName || activeCall.CallerName || "a participant";
                      })()}
                    </p>
                  )}
                  <p className="text-indigo-400 font-bold lowercase tracking-wide text-xs mt-2.5 flex items-center gap-2 justify-center">
                    <Phone className="animate-bounce animate-duration-1000" size={13} />
                    {isVideoCallType ? 'incoming video call' : 'incoming voice call'}
                  </p>
                  
                  {/* WhatsApp-style Group Participants avatars layout on incoming */}
                  {isGroupCall && (
                    <div className="mt-8 flex flex-col items-center gap-3">
                      <p className="text-xs text-zinc-400 font-bold uppercase tracking-wider">Group Call Participants</p>
                      <div className="flex -space-x-3 overflow-hidden p-1">
                        {(activeCall.participants || []).map((p: any) => {
                          const pId = p.personId || p.PersonId || p.id || p.Id;
                          if (Number(pId) === Number(currentUserId)) return null;
                          const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(pId));
                          const pName = personDetails?.name || personDetails?.Name || `User ${pId}`;
                          const pImg = personDetails?.imageUrl || personDetails?.ImageUrl || p.profileImageUrl || p.ProfileImageUrl;
                          return (
                            <div key={pId} className="w-10 h-10 rounded-full border-2 border-zinc-950 bg-zinc-800 flex items-center justify-center overflow-hidden font-bold text-xs" title={pName}>
                              {pImg ? (
                                <AuthImage src={pImg} alt={pName} className="w-full h-full object-cover" priority={FilePriority.LOW} fallback={<span>{pName.charAt(0).toUpperCase()}</span>} />
                              ) : (
                                pName.charAt(0).toUpperCase()
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Connected Call View */}
              {callState === 'connected' && (
                <div className="w-full h-full flex flex-col items-center justify-between relative">
                  
                  {/* Group Video or Voice Connected Content */}
                  {!isFullScreenOneToOneVideo && (
                    isVideoMode && isGroupCall ? (
                      <GroupVideoCallView
                        groupName={callGroupName}
                        groupImageUrl={callGroupImg}
                        callDurationFormatted={formatCallDuration(callDuration)}
                        participants={groupTileParticipants}
                        accentColor={callAccentColor}
                        controlsVisible={areCallControlsVisible}
                        mirrorLocalCamera={cameraFacingMode === 'user'}
                        onRemoteVideoRef={(pId, el) => {
                          if (!el) {
                            delete remoteVideoRefs.current[pId];
                            return;
                          }
                          remoteVideoRefs.current[pId] = el;
                        }}
                        onLocalVideoRef={(el) => {
                          localVideoRef.current = el;
                        }}
                      />
                    ) : isGroupCall ? (
                      <GroupAudioCallView
                        groupName={callGroupName}
                        groupImageUrl={callGroupImg}
                        callDurationFormatted={formatCallDuration(callDuration)}
                        participants={groupTileParticipants}
                        accentColor={callAccentColor}
                      />
                    ) : (
                      /* Direct 1-on-1 Voice Call over Chat Theme Wallpaper */
                      (() => {
                        const partner = activeCall.participants?.find((p: any) => {
                          const pId = p.personId || p.PersonId || p.id || p.Id;
                          return Number(pId) !== Number(currentUserId);
                        });
                        const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
                        const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
                        const partnerImg = activeCall.imageUrl || activeCall.ImageUrl || partner?.profileImageUrl || partner?.ProfileImageUrl || personDetails?.imageUrl || personDetails?.ImageUrl;
                        const partnerName = personDetails?.name || personDetails?.Name || activeChat?.name || "Secure Contact";

                        return (
                          <div className="w-full max-w-md flex flex-col items-center justify-center gap-6 py-10 my-auto">
                            {/* Contact Name & Duration directly below END-TO-END ENCRYPTED */}
                            <div className="fixed top-12 left-16 right-16 z-[260] flex flex-col items-center text-center pointer-events-none select-none">
                              <div className="flex items-center gap-2 bg-black/45 backdrop-blur-xl px-3.5 py-1.5 rounded-full border border-white/15 shadow-lg max-w-full">
                                <div className="w-6 h-6 rounded-full overflow-hidden border border-white/25 shrink-0 bg-zinc-800 flex items-center justify-center text-xs font-bold">
                                  {partnerImg ? (
                                    <AuthImage src={partnerImg} alt={partnerName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<span>{partnerName.charAt(0).toUpperCase()}</span>} />
                                  ) : (
                                    <span>{partnerName.charAt(0).toUpperCase()}</span>
                                  )}
                                </div>
                                <h2 className="text-sm sm:text-base font-extrabold tracking-wide text-white truncate max-w-[200px] sm:max-w-[240px] drop-shadow">
                                  {partnerName}
                                </h2>
                              </div>
                              <span className="text-zinc-200 font-mono text-xs mt-1.5 leading-none drop-shadow-md font-bold tabular-nums">
                                {formatCallDuration(callDuration)}
                              </span>
                            </div>

                            <div className="relative">
                              {/* Animated rings reflecting talking activity tinted with chat theme accent */}
                              <motion.div
                                animate={{ scale: [1, 1.25, 1], opacity: [0.45, 0.12, 0.45] }}
                                transition={{ duration: 2, repeat: Infinity }}
                                style={{ backgroundColor: `${callAccentColor}40` }}
                                className="absolute inset-0 rounded-full"
                              />
                              <motion.div
                                animate={{ scale: [1, 1.45, 1], opacity: [0.35, 0.06, 0.35] }}
                                transition={{ duration: 2, delay: 0.5, repeat: Infinity }}
                                style={{ backgroundColor: `${callAccentColor}25` }}
                                className="absolute inset-0 rounded-full"
                              />
                              <div
                                style={{ borderColor: callAccentColor }}
                                className="relative w-32 h-32 sm:w-36 sm:h-36 bg-zinc-900/80 backdrop-blur-md border-2 rounded-full flex items-center justify-center text-5xl font-black shadow-2xl overflow-hidden"
                              >
                                {partnerImg ? (
                                  <AuthImage src={partnerImg} alt={partnerName} className="w-full h-full object-cover" priority={FilePriority.NORMAL} fallback={<span>{partnerName.charAt(0).toUpperCase()}</span>} />
                                ) : (
                                  partnerName.charAt(0).toUpperCase()
                                )}
                              </div>
                            </div>

                            {/* Live Recipient Voice Modulation Bars (strictly contained inside parent div) */}
                            <div className="flex items-end gap-1.5 h-14 justify-center px-5 py-2.5 rounded-2xl bg-black/35 backdrop-blur-md border border-white/10 overflow-hidden shadow-lg" aria-label="Recipient voice activity">
                              {directVoiceModulationBars.map((barHeight, barIdx) => (
                                <motion.div
                                  key={barIdx}
                                  style={{ backgroundColor: callAccentColor }}
                                  className="w-1.5 h-full rounded-full origin-bottom"
                                  animate={{
                                    scaleY: Math.max(0.16, Math.min(1, barHeight / 40)),
                                    opacity: barHeight > 7 ? 1 : 0.45,
                                  }}
                                  transition={{
                                    duration: 0.07,
                                    ease: "easeOut",
                                  }}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })()
                    )
                  )}

                  {/* Local Video Picture-in-Picture (Top-Left Overlay; hidden when local tile is already in the multi-person group grid) */}
                  {!localRenderedInGroupGrid && isCameraEnabled && (localVideoTrack || localStream) && (isVideoCallType || isVideoMode) && (
                    <motion.div
                      drag
                      dragConstraints={{ left: -16, right: 260, top: -60, bottom: 360 }}
                      className="fixed top-24 left-4 w-24 h-36 sm:w-28 sm:h-40 bg-zinc-900 border-2 border-white/30 rounded-2xl shadow-2xl overflow-hidden z-[265] cursor-grab active:cursor-grabbing pointer-events-auto"
                    >
                      <LiveKitTrackVideo
                        track={localVideoTrack}
                        fallbackStream={localStream}
                        muted={true}
                        className={`w-full h-full object-cover ${cameraFacingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                        videoRefCallback={(el) => {
                          localVideoRef.current = el;
                        }}
                      />
                      <div className="absolute bottom-1.5 left-1.5 bg-black/60 px-1.5 py-0.5 rounded-full flex items-center gap-1 border border-white/15">
                        <div className="w-3.5 h-3.5 rounded-full overflow-hidden shrink-0 bg-zinc-700 flex items-center justify-center text-[7px] font-bold">
                          {(() => {
                            const myPerson = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(currentUserId));
                            const myImg = myPerson?.imageUrl || myPerson?.ImageUrl || myPerson?.profileImageUrl || myPerson?.ProfileImageUrl || localStorage.getItem('profile_image_url') || '';
                            return myImg ? (
                              <AuthImage src={myImg} alt="You" className="w-full h-full object-cover" priority={FilePriority.LOW} fallback={<span>Y</span>} />
                            ) : (
                              <span>Y</span>
                            );
                          })()}
                        </div>
                        <span className="text-[8px] font-bold text-white tracking-wide">
                          You
                        </span>
                      </div>
                    </motion.div>
                  )}

                </div>
              )}

            </div>

            {/* CONTROLS OVERLAY AREA (Unified floating dock for ALL connected video/audio group & non-group calls with bottom-up appear, fade-out disappear, and 10s auto-hide) */}
            <AnimatePresence>
              {(callState !== 'connected' || areCallControlsVisible) && (
                <motion.div
                  key={callState === 'connected' ? 'connected-call-controls' : 'ringing-call-controls'}
                  initial={callState === 'connected' ? { opacity: 0, y: 44 } : undefined}
                  animate={callState === 'connected' ? { opacity: 1, y: 0 } : undefined}
                  exit={callState === 'connected' ? { opacity: 0 } : undefined}
                  transition={
                    callState === 'connected'
                      ? { type: 'spring', stiffness: 360, damping: 32, opacity: { duration: 0.24 } }
                      : undefined
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    if (callState === 'connected') scheduleCallControlsAutoHide();
                  }}
                  className={
                    callState === 'connected'
                      ? 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[270] flex flex-col items-center gap-3 pointer-events-auto'
                      : 'relative z-20 p-8 pb-14 flex flex-col items-center gap-6 bg-gradient-to-t from-black/75 via-black/35 to-transparent'
                  }
                >
                  {callState === 'connected' && isAudioPlaybackBlocked && (
                    <button
                      onClick={async () => {
                        await tryStartRoomAudio(liveKitRoomRef.current);
                        (Object.values(remoteAudioRefs.current) as Array<HTMLAudioElement | null>).forEach((el) => {
                          if (el) el.play().catch(() => {});
                        });
                        setIsAudioPlaybackBlocked(false);
                      }}
                      className="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold tracking-wide shadow-lg border border-emerald-400/50 cursor-pointer"
                    >
                      Tap to enable call audio
                    </button>
                  )}
                  
                  <div
                    className={
                      callState === 'connected'
                        ? 'rounded-full bg-black/50 backdrop-blur-2xl border border-white/15 px-5 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.45)] flex items-center gap-4 sm:gap-5 justify-center'
                        : 'flex items-center gap-6 justify-center'
                    }
                  >
                    
                    {/* Outgoing Ringing controls */}
                    {callState === 'ringing_outgoing' && (
                      <>
                        <button
                          onClick={() => {
                            const nextVal = !isSpeakerMuted;
                            setIsSpeakerMuted(nextVal);
                            triggerToast(nextVal ? "Call Volume Muted" : "Speaker Volume Unmuted");
                          }}
                          className={`p-4 rounded-full transition-all border border-white/15 backdrop-blur-md ${isSpeakerMuted ? 'bg-zinc-600/80 text-white' : 'bg-zinc-800/80 hover:bg-zinc-700 text-white'}`}
                          title={isSpeakerMuted ? "Unmute Speaker" : "Mute Speaker"}
                        >
                          {isSpeakerMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
                        </button>
                        <button
                          onClick={handleEndCall}
                          className="p-5 bg-rose-600 hover:bg-rose-700 text-white rounded-full shadow-2xl transition-all border border-rose-500 transform hover:scale-105 active:scale-95"
                        >
                          <Phone size={24} className="rotate-[135deg]" />
                        </button>
                        <button
                          onClick={handleToggleMic}
                          className={`p-4 rounded-full transition-all border border-white/15 backdrop-blur-md ${isMuted ? 'bg-zinc-600/80 text-white' : 'bg-zinc-800/80 hover:bg-zinc-700 text-white'}`}
                        >
                          {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
                        </button>
                      </>
                    )}

                    {/* Incoming Ringing controls (tap or swipe left to Decline / swipe right to Accept) */}
                    {callState === 'ringing_incoming' && (
                      <div className="flex flex-col items-center gap-3">
                        <div
                          style={{
                            transform: incomingSwipeX !== 0 ? `translateX(${incomingSwipeX * 0.55}px)` : undefined,
                            transition: incomingSwipeStartRef.current ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                          className="flex gap-12 items-center"
                        >
                          <button
                            onClick={() => {
                              if (incomingSwipeTriggeredRef.current) return;
                              void handleRejectCall();
                            }}
                            className="flex flex-col items-center gap-2 cursor-pointer"
                          >
                            <div
                              className={`p-5 bg-rose-600 hover:bg-rose-700 text-white rounded-full shadow-2xl transition-all border border-rose-500 transform hover:scale-105 active:scale-95 ${
                                incomingSwipeX <= -60 ? 'scale-110 ring-4 ring-rose-400/50' : ''
                              }`}
                            >
                              <Phone size={24} className="rotate-[135deg]" />
                            </div>
                            <span className="text-[11px] font-bold tracking-wider text-rose-400">Decline</span>
                          </button>

                          {canAcceptIncoming && (
                            <button
                              onClick={() => {
                                if (incomingSwipeTriggeredRef.current) return;
                                void handleAcceptCall();
                              }}
                              className="flex flex-col items-center gap-2 cursor-pointer"
                            >
                              <div
                                className={`p-5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-full shadow-2xl transition-all border border-emerald-400 transform hover:scale-110 active:scale-95 animate-bounce ${
                                  incomingSwipeX >= 60 ? 'scale-110 ring-4 ring-emerald-300/50 animate-none' : ''
                                }`}
                              >
                                <Phone size={24} />
                              </div>
                              <span className="text-[11px] font-bold tracking-wider text-emerald-400">Accept</span>
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-4 text-[10px] font-semibold tracking-wide text-white/65 pointer-events-none select-none">
                          <span className={`flex items-center gap-1 transition-colors ${incomingSwipeX < -20 ? 'text-rose-400' : ''}`}>
                            <ChevronLeft size={12} /> Swipe left to Decline
                          </span>
                          {canAcceptIncoming && (
                            <span className={`flex items-center gap-1 transition-colors ${incomingSwipeX > 20 ? 'text-emerald-400' : ''}`}>
                              Swipe right to Accept <ChevronLeft size={12} className="rotate-180" />
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Connected active controls (unified styling for both groups and non-groups) */}
                    {callState === 'connected' && (
                      <>
                        {/* Toggle Camera (tap) / Switch Front-Rear Camera (hold 1s) — available on both video and audio calls */}
                        <button
                          onPointerDown={handleCameraBtnPointerDown}
                          onPointerUp={cancelCameraBtnLongPress}
                          onPointerLeave={cancelCameraBtnLongPress}
                          onPointerCancel={cancelCameraBtnLongPress}
                          onContextMenu={(e) => e.preventDefault()}
                          onClick={() => {
                            if (cameraLongPressTriggeredRef.current) {
                              cameraLongPressTriggeredRef.current = false;
                              return;
                            }
                            void handleToggleCamera();
                          }}
                          className={`p-4 rounded-full transition-all border border-white/15 backdrop-blur-md select-none touch-none ${
                            isHoldingCameraBtn
                              ? 'scale-90 ring-2 ring-white/80 bg-zinc-700/90 text-white'
                              : isCameraEnabled && (isVideoCallType || isVideoMode)
                              ? 'bg-zinc-800/80 hover:bg-zinc-700 text-white'
                              : 'bg-zinc-600/80 hover:bg-zinc-500/80 text-white'
                          }`}
                          title={isCameraEnabled && (isVideoCallType || isVideoMode) ? 'Tap to disable camera · Hold 1s to switch camera' : 'Tap to enable camera · Hold 1s to switch camera'}
                          aria-label={isCameraEnabled && (isVideoCallType || isVideoMode) ? 'Toggle or switch camera' : 'Enable or switch camera'}
                        >
                          {isCameraEnabled && (isVideoCallType || isVideoMode) ? <Video size={20} /> : <VideoOff size={20} />}
                        </button>

                        {/* Toggle Microphone */}
                        <button
                          onClick={handleToggleMic}
                          className={`p-4 rounded-full transition-all border backdrop-blur-md ${isMuted ? 'bg-rose-600 text-white border-rose-500 shadow-[0_0_15px_rgba(225,29,72,0.3)]' : 'border-white/15 bg-zinc-800/80 hover:bg-zinc-700 text-white'}`}
                          title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
                        >
                          {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
                        </button>

                        {/* End Call / Leave Call */}
                        {(() => {
                          const initiatorId = Number(activeCall.callerPersonId || activeCall.CallerPersonId);
                          const isInitiator = initiatorId === Number(currentUserId);
                          
                          return (
                            <button
                              onClick={handleEndCall}
                              className="p-5 bg-rose-600 hover:bg-rose-700 text-white rounded-full shadow-2xl transition-all border border-rose-500 transform hover:scale-105 active:scale-95"
                              title={isInitiator ? "End Call (For All)" : "Leave Call"}
                            >
                              <Phone size={24} className="rotate-[135deg]" />
                            </button>
                          );
                        })()}

                        {/* Loudspeaker */}
                        <button
                          onClick={() => {
                            const nextVal = !isSpeakerMuted;
                            setIsSpeakerMuted(nextVal);
                            triggerToast(nextVal ? "Loudspeaker Off (Muted)" : "Loudspeaker On");
                          }}
                          className={`p-4 rounded-full transition-all border backdrop-blur-md ${!isSpeakerMuted ? 'bg-emerald-600/90 border-emerald-400/50 text-white shadow-[0_0_15px_rgba(16,185,129,0.3)]' : 'border-white/15 bg-zinc-800/80 hover:bg-zinc-700 text-white'}`}
                          title={!isSpeakerMuted ? "Disable Loudspeaker" : "Enable Loudspeaker"}
                        >
                          {!isSpeakerMuted ? <Volume2 size={20} /> : <VolumeX size={20} />}
                        </button>
                      </>
                    )}

                  </div>
                </motion.div>
              )}
            </AnimatePresence>

          </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Active Call Banner rendered between App Header and contents below */}
      {callState !== 'idle' && activeCall && isCallMinimized && (() => {
        const bannerChatId = activeCall.chatId || activeCall.ChatId;
        const foundChat = localChatList.find(c => String(c.id) === String(bannerChatId));
        const isGroupCall = foundChat
          ? Boolean(foundChat.isGroup)
          : Boolean(activeCall.isGroup || activeCall.IsGroup);
        let bannerChatName = '';
        let bannerChatImg = '';
        if (isGroupCall) {
          bannerChatName = foundChat?.name || activeCall.chatName || activeCall.ChatName || activeCall.groupName || activeCall.GroupName || 'Secure Group';
          bannerChatImg = foundChat?.imageUrl || foundChat?.ImageUrl || activeCall.imageUrl || activeCall.ImageUrl || '';
        } else {
          const partner = activeCall.participants?.find((p: any) => {
            const pId = p.personId || p.PersonId || p.id || p.Id;
            return Number(pId) !== Number(currentUserId);
          });
          const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
          const personDetails = availablePersons.find(ap => Number(ap.id || ap.Id) === Number(partnerId));
          bannerChatName = foundChat?.name || personDetails?.name || personDetails?.Name || activeChat?.name || 'Secure Contact';
          bannerChatImg = activeCall.imageUrl || activeCall.ImageUrl || partner?.profileImageUrl || partner?.ProfileImageUrl || personDetails?.imageUrl || personDetails?.ImageUrl || foundChat?.imageUrl || foundChat?.ImageUrl || '';
        }

        const bannerElement = (
          <div
            onClick={() => {
              triggerHaptic('light');
              setIsCallMinimized(false);
            }}
            className="w-full bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white px-4 py-2 flex items-center justify-between gap-3 cursor-pointer select-none border-b border-emerald-500/40 shadow-sm transition-colors"
            role="button"
            tabIndex={0}
            title="Tap to return to call"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white"></span>
              </span>
              {activeCall.type === 2 || activeCall.Type === 2 ? (
                <Video size={14} className="shrink-0 text-white/95" />
              ) : (
                <Phone size={14} className="shrink-0 text-white/95" />
              )}
              {bannerChatImg ? (
                <div className="w-5 h-5 rounded-full overflow-hidden border border-white/30 shrink-0 bg-zinc-800 flex items-center justify-center text-[9px] font-bold">
                  <AuthImage src={bannerChatImg} alt={bannerChatName} className="w-full h-full object-cover" priority={FilePriority.LOW} fallback={<span>{bannerChatName.charAt(0).toUpperCase()}</span>} />
                </div>
              ) : null}
              <span className="text-xs font-bold truncate">{bannerChatName}</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs font-mono font-bold tabular-nums bg-black/20 px-2 py-0.5 rounded-full">
                {callState === 'connected' ? formatCallDuration(callDuration) : 'Ringing...'}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleEndCall();
                }}
                className="p-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition-colors cursor-pointer"
                title="End Call"
              >
                <PhoneOff size={13} />
              </button>
            </div>
          </div>
        );

        return callBannerContainer ? createPortal(bannerElement, callBannerContainer) : null;
      })()}

      {/* Camera and Microphone Permission Modal */}
      <AnimatePresence>
        {showCameraPermissionModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[280] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className="bg-zinc-900 border border-zinc-800 text-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl p-6 relative flex flex-col items-center text-center"
            >
              {/* WhatsApp-style Camera Badge Icon */}
              <div className="relative mb-6">
                <div className="absolute inset-0 bg-emerald-500/20 rounded-full blur-xl animate-pulse" />
                <div className="w-16 h-16 bg-zinc-800 border-2 border-emerald-500 rounded-full flex items-center justify-center text-emerald-400 shadow-lg relative">
                  <Camera size={28} className="animate-pulse" />
                </div>
              </div>

              <h3 className="text-lg font-black tracking-wide uppercase text-zinc-100 mb-2">
                Camera Access Required
              </h3>
              
              <p className="text-zinc-400 text-xs leading-relaxed max-w-xs mb-6 font-medium">
                Home Security requires access to your camera and microphone to start high-fidelity, end-to-end encrypted video calls just like in WhatsApp.
              </p>

              {/* Secure tag */}
              <div className="flex items-center gap-1.5 bg-zinc-800 px-3 py-1.5 rounded-full border border-zinc-700/50 mb-6">
                <Lock size={12} className="text-emerald-500" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">Privacy Secured</span>
              </div>

              <div className="flex w-full gap-3">
                <button
                  onClick={() => {
                    triggerHaptic('light');
                    setShowCameraPermissionModal(false);
                    setPendingCallType(null);
                  }}
                  className="flex-1 py-3 bg-zinc-800 hover:bg-zinc-750 active:scale-95 text-zinc-400 hover:text-zinc-200 text-xs font-black uppercase tracking-wider rounded-xl transition-all border border-zinc-700 cursor-pointer"
                >
                  Deny
                </button>
                <button
                  onClick={async () => {
                    triggerHaptic('medium');
                    setShowCameraPermissionModal(false);
                    
                    // Request both camera and microphone permissions explicitly
                    try {
                      const stream = await navigator.mediaDevices.getUserMedia({
                        audio: true,
                        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }
                      });
                      
                      // Stop the tracks immediately because LiveKit/call setup will acquire and bind them
                      stream.getTracks().forEach(t => t.stop());
                      
                      // Proceed with the call
                      if (pendingCallType) {
                        proceedWithStartCall(pendingCallType);
                        setPendingCallType(null);
                      } else {
                        proceedWithAcceptCall();
                      }
                    } catch (err) {
                      console.warn("User denied camera access inside browser prompt", err);
                      triggerToast("Camera access is required for calls");
                      setPendingCallType(null);
                    }
                  }}
                  className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-emerald-500/20 transition-all border border-emerald-400 cursor-pointer"
                >
                  Allow Access
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* WhatsApp-style Profile Picture Quick Preview Popup */}
      <AnimatePresence>
        {profilePreviewChat && (() => {
          const previewChat = profilePreviewChat;
          const partner = !previewChat.isGroup
            ? previewChat.participants?.find((p: any) => {
                const pId = p.personId || p.PersonId || p.id || p.Id;
                return Number(pId) !== Number(currentUserId);
              })
            : undefined;
          const partnerId = partner?.personId || partner?.PersonId || partner?.id || partner?.Id;
          const personDetails = partnerId
            ? availablePersons.find((ap) => Number(ap.id || ap.Id) === Number(partnerId))
            : undefined;
          const displayName = previewChat.isGroup
            ? previewChat.name
            : personDetails?.name || personDetails?.Name || previewChat.name;
          const displayImg = previewChat.isGroup
            ? previewChat.imageUrl
            : previewChat.imageUrl ||
              previewChat.ImageUrl ||
              previewChat.partnerImageUrl ||
              partner?.profileImageUrl ||
              partner?.ProfileImageUrl ||
              partner?.imageUrl ||
              partner?.ImageUrl ||
              personDetails?.imageUrl ||
              personDetails?.ImageUrl;

          const openPreviewChat = (openInfo = false) => {
            setProfilePreviewChat(null);
            setActiveChat({ ...previewChat, unread: 0 });
            markChatRead(previewChat.id);
            if (openInfo) {
              setShowChatInfo(true);
            }
          };

          return (
            <motion.div
              key="profile-preview-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setProfilePreviewChat(null)}
              className="fixed inset-0 z-[210] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-6"
            >
              <motion.div
                key="profile-preview-card"
                initial={{ opacity: 0, scale: 0.88, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 8 }}
                transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                onClick={(e) => e.stopPropagation()}
                className="w-[272px] max-w-full bg-white dark:bg-[#202C33] rounded-2xl overflow-hidden shadow-2xl border border-black/10 dark:border-white/10"
              >
                <div className="relative w-full aspect-square bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center overflow-hidden">
                  {displayImg ? (
                    <AuthImage
                      src={displayImg}
                      alt={displayName}
                      className="w-full h-full object-cover"
                      priority={FilePriority.NORMAL}
                      fallback={
                        previewChat.isGroup ? (
                          <Users size={72} className="text-zinc-500" />
                        ) : (
                          <span className="text-7xl font-black text-zinc-500">
                            {displayName.charAt(0).toUpperCase()}
                          </span>
                        )
                      }
                    />
                  ) : previewChat.isGroup ? (
                    <Users size={72} className="text-zinc-500" />
                  ) : (
                    <span className="text-7xl font-black text-zinc-500">
                      {displayName.charAt(0).toUpperCase()}
                    </span>
                  )}

                  {/* Top translucent name overlay (WhatsApp style) */}
                  <div className="absolute top-0 inset-x-0 px-3.5 py-2.5 bg-gradient-to-b from-black/65 via-black/40 to-transparent">
                    <p className="text-white font-semibold text-base truncate drop-shadow-sm">
                      {displayName}
                    </p>
                  </div>
                </div>

                {/* WhatsApp-style action icons bar */}
                <div className="grid grid-cols-4 bg-white dark:bg-[#202C33] divide-x divide-black/[0.04] dark:divide-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      openPreviewChat(false);
                    }}
                    className="py-3.5 flex items-center justify-center text-[#00A884] hover:bg-zinc-100 dark:hover:bg-white/5 active:scale-95 transition-all cursor-pointer"
                    title="Message"
                    aria-label={`Message ${displayName}`}
                  >
                    <MessageCircle size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setProfilePreviewChat(null);
                      void handleTriggerStartCall(1, previewChat);
                    }}
                    className="py-3.5 flex items-center justify-center text-[#00A884] hover:bg-zinc-100 dark:hover:bg-white/5 active:scale-95 transition-all cursor-pointer"
                    title="Voice call"
                    aria-label={`Voice call ${displayName}`}
                  >
                    <Phone size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setProfilePreviewChat(null);
                      void handleTriggerStartCall(2, previewChat);
                    }}
                    className="py-3.5 flex items-center justify-center text-[#00A884] hover:bg-zinc-100 dark:hover:bg-white/5 active:scale-95 transition-all cursor-pointer"
                    title="Video call"
                    aria-label={`Video call ${displayName}`}
                  >
                    <Video size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      openPreviewChat(true);
                    }}
                    className="py-3.5 flex items-center justify-center text-[#00A884] hover:bg-zinc-100 dark:hover:bg-white/5 active:scale-95 transition-all cursor-pointer"
                    title={previewChat.isGroup ? 'Group info' : 'Contact info'}
                    aria-label={`Info for ${displayName}`}
                  >
                    <Info size={20} />
                  </button>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

    </div>
  );
}
