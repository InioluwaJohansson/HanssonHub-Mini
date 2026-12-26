import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Phone,
  Video,
  Search,
  UserPlus,
  ChevronRight,
  Users,
  Camera,
  Edit2,
  Check,
  X,
  Download,
  Trash2,
  FileText,
  Link2,
  ExternalLink,
  Play,
  LoaderCircle,
  UserMinus,
  Music,
} from 'lucide-react';
import { AuthImage, AuthVideo } from './AuthMedia';
import { getAttachmentFilePointer, parseServerDate } from '../utils/api';
import { FilePriority, downloadAuthenticatedFile } from '../utils/fileLoader';
import { MessageType } from '../types/chat';
import { triggerHaptic } from '../utils/haptics';

interface ChatInfoOverlayProps {
  activeChat: any;
  messages: any[];
  allChats: any[];
  availablePersons: any[];
  currentUserId: number;
  onlineUsers: Set<number>;
  chatThemeColor: string;
  isEditingGroupChat: boolean;
  setIsEditingGroupChat: (val: boolean) => void;
  editGroupName: string;
  setEditGroupName: (val: string) => void;
  editGroupDescription: string;
  setEditGroupDescription: (val: string) => void;
  editGroupImagePreview: string | null;
  setEditGroupImagePreview: (val: string | null) => void;
  setEditGroupImage: (val: File | null) => void;
  isUpdatingGroup: boolean;
  isManagingParticipants: boolean;
  onClose: () => void;
  onStartVoiceCall: () => void;
  onStartVideoCall: () => void;
  onOpenSearch: () => void;
  onOpenMediaPreview: (items: any[], idx: number) => void;
  onSaveGroupEdit: () => void;
  onPickGroupImage: (dataUrl: string) => void;
  onAddParticipants: (ids: number[]) => Promise<void> | void;
  onRemoveParticipant: (personId: number) => void;
  onOpenDirectChat: (personId: number, name: string) => void;
  onOpenGroupChat: (chat: any) => void;
  onExportChat: () => void;
  onDeleteChat: () => void;
  onToast: (msg: string) => void;
}

type InfoSubView = 'info' | 'shared' | 'addMembers';
type SharedTab = 'media' | 'docs' | 'links';

const URL_REGEX = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;

const formatBytes = (bytes?: number) => {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatShortDate = (iso?: string) => {
  if (!iso) return '';
  const d = parseServerDate(iso);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};

const getDomainLabel = (rawUrl: string) => {
  try {
    const normalized = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
    return new URL(normalized).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
};

export function ChatInfoOverlay({
  activeChat,
  messages,
  allChats,
  availablePersons,
  currentUserId,
  onlineUsers,
  chatThemeColor,
  isEditingGroupChat,
  setIsEditingGroupChat,
  editGroupName,
  setEditGroupName,
  editGroupDescription,
  setEditGroupDescription,
  editGroupImagePreview,
  setEditGroupImagePreview,
  setEditGroupImage,
  isUpdatingGroup,
  isManagingParticipants,
  onClose,
  onStartVoiceCall,
  onStartVideoCall,
  onOpenSearch,
  onOpenMediaPreview,
  onSaveGroupEdit,
  onPickGroupImage,
  onAddParticipants,
  onRemoveParticipant,
  onOpenDirectChat,
  onOpenGroupChat,
  onExportChat,
  onDeleteChat,
  onToast,
}: ChatInfoOverlayProps) {
  const [subView, setSubView] = useState<InfoSubView>('info');
  const [sharedTab, setSharedTab] = useState<SharedTab>('media');
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedToAdd, setSelectedToAdd] = useState<number[]>([]);

  const isGroup = Boolean(activeChat?.isGroup);
  const chatScope = activeChat?.id ? `chat:${activeChat.id}` : undefined;

  // Resolve display info for direct chat partner or group
  const partnerInfo = useMemo(() => {
    if (isGroup || !activeChat) return null;
    const partner = activeChat.participants?.find((p: any) => {
      const pId = p.personId ?? p.PersonId ?? p.id ?? p.Id;
      return Number(pId) !== Number(currentUserId);
    });
    const partnerId = Number(partner?.personId ?? partner?.PersonId ?? partner?.id ?? partner?.Id ?? 0);
    const person = availablePersons.find((ap) => Number(ap.id ?? ap.Id) === partnerId);
    const name = person?.name || person?.Name || partner?.fullName || partner?.FullName || activeChat.name || 'Contact';
    const imageUrl =
      activeChat.imageUrl ||
      activeChat.ImageUrl ||
      partner?.profileImageUrl ||
      partner?.ProfileImageUrl ||
      person?.imageUrl ||
      person?.ImageUrl ||
      '';
    const isOnline =
      Boolean(partnerId) &&
      (onlineUsers.has(partnerId) || Boolean(partner?.isOnline ?? partner?.IsOnline));
    const email = person?.email || person?.Email || '';
    const username = person?.userName || person?.UserName || '';
    return { partnerId, name, imageUrl, isOnline, email, username };
  }, [isGroup, activeChat, availablePersons, currentUserId, onlineUsers]);

  const displayName = isGroup ? activeChat?.name || 'Group' : partnerInfo?.name || activeChat?.name || 'Contact';
  const displayImage = isGroup
    ? editGroupImagePreview || activeChat?.imageUrl || activeChat?.ImageUrl || ''
    : partnerInfo?.imageUrl || '';

  // Partition shared Media (images/videos), Docs (non-media files/audio), and Links from messages
  const { mediaItems, docItems, linkItems } = useMemo(() => {
    const media: any[] = [];
    const docs: any[] = [];
    const links: { url: string; href: string; domain: string; text: string; sentAt?: string; msgId: string }[] = [];
    const sorted = [...(messages || [])].sort(
      (a, b) => parseServerDate(b?.sentAt).getTime() - parseServerDate(a?.sentAt).getTime()
    );

    for (const msg of sorted) {
      if (!msg || msg.isDeleted) continue;

      const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
      if (atts.length > 0) {
        for (const att of atts) {
          const pointer = getAttachmentFilePointer(att);
          if (!pointer) continue;
          const fileName = att.fileName || att.FileName || 'Attachment';
          const contentType = (att.contentType || att.ContentType || '').toLowerCase();
          const typeVal = att.type !== undefined ? att.type : att.Type;
          const lowerName = fileName.toLowerCase();
          const fileSize = att.fileSize || att.FileSize || 0;

          const isAud =
            contentType.includes('audio') ||
            typeVal === MessageType.Audio ||
            typeVal === 'Audio' ||
            typeVal === 3 ||
            (!contentType.includes('video') && /\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/.test(lowerName));
          const isImg =
            !isAud &&
            (contentType.includes('image') ||
              typeVal === MessageType.Image ||
              typeVal === 'Image' ||
              typeVal === 1 ||
              /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/.test(lowerName));
          const isVid =
            !isAud &&
            !isImg &&
            (contentType.includes('video') ||
              typeVal === MessageType.Video ||
              typeVal === 'Video' ||
              typeVal === 2 ||
              /\.(mp4|m4v|webm|mov|avi|mkv)$/.test(lowerName));

          if (isImg || isVid) {
            media.push({
              ...att,
              isImg,
              isVid,
              fileName,
              contentType,
              fileSize,
              filePath: pointer,
              sentAt: msg.sentAt,
            });
          } else {
            docs.push({
              fileName,
              contentType,
              fileSize,
              pointer,
              isAudio: isAud,
              sentAt: msg.sentAt,
            });
          }
        }
      } else if ((msg.type === 'image' || msg.type === 'video') && msg.mediaUrl) {
        media.push({
          isImg: msg.type === 'image',
          isVid: msg.type === 'video',
          fileName: msg.type === 'image' ? 'Image' : 'Video',
          filePath: msg.mediaUrl,
          sentAt: msg.sentAt,
        });
      } else if (msg.type === 'audio' && msg.mediaUrl) {
        docs.push({
          fileName: 'Voice message',
          contentType: 'audio/mpeg',
          fileSize: 0,
          pointer: msg.mediaUrl,
          isAudio: true,
          sentAt: msg.sentAt,
        });
      }

      const txt = typeof msg.text === 'string' ? msg.text : '';
      if (txt) {
        const matches = txt.match(URL_REGEX);
        if (matches) {
          for (const raw of matches) {
            const clean = raw.replace(/[),.;!?]+$/, '');
            const href = clean.startsWith('http') ? clean : `https://${clean}`;
            links.push({
              url: clean,
              href,
              domain: getDomainLabel(clean),
              text: txt,
              sentAt: msg.sentAt,
              msgId: String(msg.id || ''),
            });
          }
        }
      }
    }

    return { mediaItems: media, docItems: docs, linkItems: links };
  }, [messages]);

  const totalSharedCount = mediaItems.length + docItems.length + linkItems.length;

  // Groups in common (for non-group chats)
  const groupsInCommon = useMemo(() => {
    if (isGroup || !partnerInfo?.partnerId) return [];
    return (allChats || []).filter((c) => {
      if (!c?.isGroup) return false;
      const parts = Array.isArray(c.participants) ? c.participants : [];
      return parts.some(
        (p: any) => Number(p.personId ?? p.PersonId ?? p.id ?? p.Id) === partnerInfo.partnerId
      );
    });
  }, [isGroup, allChats, partnerInfo?.partnerId]);

  const sortedParticipants = useMemo(() => {
    if (!isGroup || !Array.isArray(activeChat?.participants)) return [];
    return [...activeChat.participants].sort((a, b) => {
      const aId = Number(a.personId ?? a.PersonId ?? 0);
      const bId = Number(b.personId ?? b.PersonId ?? 0);
      if (aId === Number(currentUserId)) return -1;
      if (bId === Number(currentUserId)) return 1;
      const aAdmin = Boolean(a.isAdmin ?? a.IsAdmin);
      const bAdmin = Boolean(b.isAdmin ?? b.IsAdmin);
      if (aAdmin && !bAdmin) return -1;
      if (!aAdmin && bAdmin) return 1;
      return 0;
    });
  }, [isGroup, activeChat?.participants, currentUserId]);

  const availableToAdd = useMemo(() => {
    if (!isGroup) return [];
    const existingIds = new Set(
      (activeChat?.participants || []).map((p: any) => Number(p.personId ?? p.PersonId ?? p.id ?? p.Id))
    );
    return availablePersons.filter((person) => {
      const pId = Number(person.id ?? person.Id);
      if (existingIds.has(pId)) return false;
      if (!memberSearch.trim()) return true;
      return (person.name || person.Name || '').toLowerCase().includes(memberSearch.toLowerCase());
    });
  }, [isGroup, activeChat?.participants, availablePersons, memberSearch]);

  const openSharedWithTab = (tab: SharedTab) => {
    triggerHaptic('light');
    setSharedTab(tab);
    setSubView('shared');
  };

  const handleConfirmAddMembers = async () => {
    if (selectedToAdd.length === 0) return;
    triggerHaptic('medium');
    await onAddParticipants(selectedToAdd);
    setSelectedToAdd([]);
    setMemberSearch('');
    setSubView('info');
  };

  const handleStartEdit = () => {
    triggerHaptic('light');
    setEditGroupName(activeChat.name || '');
    setEditGroupDescription(activeChat.description || '');
    setEditGroupImagePreview(null);
    setEditGroupImage(null);
    setIsEditingGroupChat(true);
  };

  const handleDownloadDoc = async (pointer: string, name: string) => {
    triggerHaptic('light');
    try {
      await downloadAuthenticatedFile(pointer, name);
      onToast(`Downloaded ${name}`);
    } catch {
      onToast('Download failed');
    }
  };

  // Sub-view: Shared Media, Docs & Links Browser
  if (subView === 'shared') {
    return (
      <motion.div
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 24 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="absolute inset-0 z-[105] bg-white dark:bg-[#0B141A] flex flex-col"
      >
        <header className="h-[58px] px-2 flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111B21] shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setSubView('info');
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            aria-label="Back to info"
          >
            <ArrowLeft size={21} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-bold text-zinc-900 dark:text-zinc-100 truncate">
              {displayName}
            </h2>
          </div>
        </header>

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111B21] shrink-0">
          {(
            [
              { id: 'media', label: `Media (${mediaItems.length})` },
              { id: 'docs', label: `Docs (${docItems.length})` },
              { id: 'links', label: `Links (${linkItems.length})` },
            ] as { id: SharedTab; label: string }[]
          ).map((t) => {
            const active = sharedTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setSharedTab(t.id);
                }}
                className={`py-3 text-xs font-bold uppercase tracking-wide relative transition-colors cursor-pointer ${
                  active
                    ? 'text-[#00A884]'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                {t.label}
                {active && (
                  <span className="absolute bottom-0 left-4 right-4 h-[3px] rounded-t-full bg-[#00A884]" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto bg-zinc-50 dark:bg-[#0B141A]">
          {sharedTab === 'media' && (
            mediaItems.length === 0 ? (
              <div className="py-20 text-center text-sm text-zinc-400">No media shared yet.</div>
            ) : (
              <div className="grid grid-cols-3 gap-0.5 p-0.5">
                {mediaItems.map((item, idx) => (
                  <button
                    key={`${item.filePath}-${idx}`}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenMediaPreview(mediaItems, idx);
                    }}
                    className="aspect-square relative overflow-hidden bg-zinc-200 dark:bg-zinc-900 cursor-pointer group"
                  >
                    {item.isImg ? (
                      <AuthImage
                        src={item.filePath}
                        fileName={item.fileName}
                        priority={FilePriority.CHAT_IMAGE}
                        scope={chatScope}
                        alt=""
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    ) : (
                      <>
                        <AuthVideo
                          src={item.filePath}
                          fileName={item.fileName}
                          contentType={item.contentType}
                          priority={FilePriority.CHAT_AUDIO_VIDEO}
                          scope={chatScope}
                          controls={false}
                          compact
                          muted
                          playsInline
                          preload="auto"
                          className="w-full h-full object-cover pointer-events-none"
                        />
                        <div className="absolute inset-0 bg-black/25 flex items-center justify-center pointer-events-none">
                          <Play size={22} className="text-white fill-white drop-shadow" />
                        </div>
                      </>
                    )}
                  </button>
                ))}
              </div>
            )
          )}

          {sharedTab === 'docs' && (
            docItems.length === 0 ? (
              <div className="py-20 text-center text-sm text-zinc-400">No documents shared yet.</div>
            ) : (
              <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80 bg-white dark:bg-[#111B21]">
                {docItems.map((doc, idx) => (
                  <button
                    key={`${doc.pointer}-${idx}`}
                    type="button"
                    onClick={() => handleDownloadDoc(doc.pointer, doc.fileName)}
                    className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors text-left cursor-pointer"
                  >
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        doc.isAudio
                          ? 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                      }`}
                    >
                      {doc.isAudio ? <Music size={20} /> : <FileText size={20} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {doc.fileName}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                        {[formatBytes(doc.fileSize), formatShortDate(doc.sentAt)].filter(Boolean).join(' · ') || 'Document'}
                      </p>
                    </div>
                    <Download size={18} className="text-zinc-400 shrink-0" />
                  </button>
                ))}
              </div>
            )
          )}

          {sharedTab === 'links' && (
            linkItems.length === 0 ? (
              <div className="py-20 text-center text-sm text-zinc-400">No links shared yet.</div>
            ) : (
              <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80 bg-white dark:bg-[#111B21]">
                {linkItems.map((link, idx) => (
                  <a
                    key={`${link.msgId}-${idx}`}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-start gap-3 px-4 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors"
                  >
                    <div className="w-11 h-11 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                      <Link2 size={20} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {link.domain}
                      </p>
                      <p className="text-xs text-[#00A884] truncate mt-0.5">{link.url}</p>
                      {link.text && link.text.trim() !== link.url && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-1">
                          {link.text}
                        </p>
                      )}
                      {link.sentAt && (
                        <p className="text-[11px] text-zinc-400 mt-1">{formatShortDate(link.sentAt)}</p>
                      )}
                    </div>
                    <ExternalLink size={16} className="text-zinc-400 shrink-0 mt-1" />
                  </a>
                ))}
              </div>
            )
          )}
        </div>
      </motion.div>
    );
  }

  // Sub-view: Add Members (for groups)
  if (subView === 'addMembers' && isGroup) {
    return (
      <motion.div
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 24 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="absolute inset-0 z-[105] bg-white dark:bg-[#0B141A] flex flex-col"
      >
        <header className="h-[58px] px-2 flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111B21] shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setSelectedToAdd([]);
              setMemberSearch('');
              setSubView('info');
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            aria-label="Back"
          >
            <ArrowLeft size={21} />
          </button>
          <div className="flex-1 min-w-0">
            <h2 className="text-[16px] font-bold text-zinc-900 dark:text-zinc-100 truncate">
              Add members
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {selectedToAdd.length > 0 ? `${selectedToAdd.length} selected` : 'Select contacts'}
            </p>
          </div>
        </header>

        <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-[#111B21]">
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              autoComplete="off"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Search contacts..."
              className="w-full bg-zinc-100 dark:bg-zinc-800 rounded-full py-2 pl-9 pr-4 text-sm text-zinc-900 dark:text-zinc-100 outline-none placeholder-zinc-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pb-24">
          {availableToAdd.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-400 px-6">
              {memberSearch.trim()
                ? `No contacts matching "${memberSearch}"`
                : 'All available users are already in this group.'}
            </div>
          ) : (
            availableToAdd.map((person) => {
              const pId = Number(person.id ?? person.Id);
              const pName = person.name || person.Name || `User #${pId}`;
              const pImg = person.imageUrl || person.ImageUrl || person.profileImageUrl || person.ProfileImageUrl;
              const isSelected = selectedToAdd.includes(pId);
              return (
                <button
                  key={pId}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedToAdd((prev) =>
                      prev.includes(pId) ? prev.filter((x) => x !== pId) : [...prev, pId]
                    );
                  }}
                  className="w-full flex items-center gap-3.5 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors text-left cursor-pointer"
                >
                  <div className="relative w-11 h-11 shrink-0">
                    <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-sm font-bold text-zinc-600 dark:text-zinc-300">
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
                    {isSelected && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#00A884] text-white border-2 border-white dark:border-[#0B141A] flex items-center justify-center">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <span className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {pName}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {selectedToAdd.length > 0 && (
          <button
            type="button"
            disabled={isManagingParticipants}
            onClick={handleConfirmAddMembers}
            style={{ backgroundColor: '#00A884' }}
            className="absolute bottom-6 right-5 w-14 h-14 rounded-2xl text-white shadow-[0_8px_24px_rgba(0,168,132,0.4)] flex items-center justify-center hover:brightness-105 active:scale-95 transition-all disabled:opacity-60 cursor-pointer"
            aria-label="Confirm add members"
          >
            {isManagingParticipants ? (
              <LoaderCircle size={22} className="animate-spin" />
            ) : (
              <Check size={26} strokeWidth={2.5} />
            )}
          </button>
        )}
      </motion.div>
    );
  }

  // Main Sub-view: WhatsApp Contact Info / Group Info
  return (
    <motion.div
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="absolute inset-0 z-[100] bg-[#F0F2F5] dark:bg-[#0B141A] flex flex-col"
    >
      {/* Top Bar */}
      <header className="h-[56px] px-2 flex items-center justify-between bg-white dark:bg-[#111B21] border-b border-zinc-200/70 dark:border-zinc-800/80 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsEditingGroupChat(false);
              onClose();
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            aria-label="Back to chat"
          >
            <ArrowLeft size={21} />
          </button>
          <h2 className="text-[16px] font-bold text-zinc-900 dark:text-zinc-100 truncate">
            {isGroup ? 'Group info' : 'Contact info'}
          </h2>
        </div>

        {isGroup && !isEditingGroupChat && (
          <button
            type="button"
            onClick={handleStartEdit}
            className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            aria-label="Edit group info"
            title="Edit group info"
          >
            <Edit2 size={18} />
          </button>
        )}
      </header>

      {/* Scrollable WhatsApp Info Sections */}
      <div className="flex-1 overflow-y-auto flex flex-col gap-2.5 pb-10">
        {/* Hero Profile Card */}
        <section className="bg-white dark:bg-[#111B21] px-5 pt-6 pb-5 flex flex-col items-center text-center shadow-sm">
          <div className="relative w-28 h-28 mb-3.5">
            <div className="w-28 h-28 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-4xl font-extrabold text-zinc-600 dark:text-zinc-300 border border-black/10 dark:border-white/10 shadow-sm">
              {displayImage ? (
                displayImage.startsWith('blob:') || displayImage.startsWith('data:') ? (
                  <img src={displayImage} alt={displayName} className="w-full h-full object-cover" />
                ) : (
                  <AuthImage
                    src={displayImage}
                    alt={displayName}
                    scope={chatScope}
                    className="w-full h-full object-cover"
                    priority={FilePriority.CHAT_FILE}
                    fallback={isGroup ? <Users size={42} /> : <span>{displayName.charAt(0).toUpperCase()}</span>}
                  />
                )
              ) : isGroup ? (
                <Users size={42} />
              ) : (
                displayName.charAt(0).toUpperCase()
              )}
            </div>

            {isGroup && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingGroupChat) handleStartEdit();
                    const el = document.getElementById('whatsapp_edit_group_img');
                    if (el) el.click();
                  }}
                  style={{ backgroundColor: chatThemeColor }}
                  className="absolute bottom-0.5 right-0.5 w-9 h-9 rounded-full text-white border-2 border-white dark:border-[#111B21] flex items-center justify-center shadow-md cursor-pointer"
                  aria-label="Change group icon"
                >
                  <Camera size={16} />
                </button>
                <input
                  id="whatsapp_edit_group_img"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      const file = e.target.files[0];
                      const reader = new FileReader();
                      reader.readAsDataURL(file);
                      reader.onload = () => {
                        onPickGroupImage(reader.result as string);
                      };
                    }
                    e.target.value = '';
                  }}
                />
              </>
            )}
          </div>

          {isGroup && isEditingGroupChat ? (
            <div className="w-full max-w-xs flex flex-col gap-3 mt-1 text-left">
              <div>
                <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  Group name
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  value={editGroupName}
                  onChange={(e) => setEditGroupName(e.target.value)}
                  className="w-full py-1.5 bg-transparent border-b-2 border-[#00A884] text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  Description
                </label>
                <textarea
                  autoComplete="off"
                  rows={2}
                  value={editGroupDescription}
                  onChange={(e) => setEditGroupDescription(e.target.value)}
                  placeholder="Add group description..."
                  className="w-full py-1.5 bg-transparent border-b border-zinc-300 dark:border-zinc-700 focus:border-[#00A884] text-sm text-zinc-800 dark:text-zinc-200 outline-none resize-none"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={isUpdatingGroup}
                  onClick={() => {
                    setIsEditingGroupChat(false);
                    setEditGroupImagePreview(null);
                    setEditGroupImage(null);
                  }}
                  className="flex-1 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <X size={14} /> Cancel
                </button>
                <button
                  type="button"
                  disabled={isUpdatingGroup}
                  onClick={onSaveGroupEdit}
                  style={{ backgroundColor: '#00A884' }}
                  className="flex-1 py-2 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  {isUpdatingGroup ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
                  Save
                </button>
              </div>
            </div>
          ) : (
            <>
              <h3 className="text-[22px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
                {displayName}
              </h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
                {isGroup
                  ? `Group · ${sortedParticipants.length} member${sortedParticipants.length === 1 ? '' : 's'}`
                  : partnerInfo?.email || partnerInfo?.username || (partnerInfo?.isOnline ? 'Online' : 'Offline')}
              </p>
              {!isGroup && (partnerInfo?.email || partnerInfo?.username) && (
                <p className={`text-xs font-semibold mt-1 flex items-center gap-1.5 ${partnerInfo.isOnline ? 'text-[#00A884]' : 'text-zinc-400'}`}>
                  <span className={`w-2 h-2 rounded-full ${partnerInfo.isOnline ? 'bg-[#00A884]' : 'bg-zinc-400'}`} />
                  {partnerInfo.isOnline ? 'Online' : 'Offline'}
                </p>
              )}
            </>
          )}

          {/* WhatsApp Quick Actions Row */}
          <div className={`grid ${isGroup ? 'grid-cols-4' : 'grid-cols-3'} gap-2.5 w-full mt-5`}>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onClose();
                onStartVoiceCall();
              }}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl border border-zinc-200 dark:border-zinc-700/80 hover:bg-zinc-50 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
            >
              <Phone size={20} className="text-[#00A884]" />
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">Audio</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onClose();
                onStartVideoCall();
              }}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl border border-zinc-200 dark:border-zinc-700/80 hover:bg-zinc-50 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
            >
              <Video size={20} className="text-[#00A884]" />
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">Video</span>
            </button>

            {isGroup && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setSubView('addMembers');
                }}
                className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl border border-zinc-200 dark:border-zinc-700/80 hover:bg-zinc-50 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
              >
                <UserPlus size={20} className="text-[#00A884]" />
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">Add</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onClose();
                onOpenSearch();
              }}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl border border-zinc-200 dark:border-zinc-700/80 hover:bg-zinc-50 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
            >
              <Search size={20} className="text-[#00A884]" />
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">Search</span>
            </button>
          </div>
        </section>

        {/* Group Description Card */}
        {isGroup && !isEditingGroupChat && (
          <section className="bg-white dark:bg-[#111B21] px-5 py-3.5 shadow-sm">
            <button
              type="button"
              onClick={handleStartEdit}
              className="w-full text-left cursor-pointer"
            >
              {activeChat?.description ? (
                <>
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                    {activeChat.description}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">Tap to edit group description</p>
                </>
              ) : (
                <p className="text-sm font-semibold text-[#00A884]">Add group description</p>
              )}
            </button>
          </section>
        )}

        {/* Media, links, and docs Card */}
        <section className="bg-white dark:bg-[#111B21] py-3.5 shadow-sm">
          <button
            type="button"
            onClick={() => openSharedWithTab('media')}
            className="w-full px-5 flex items-center justify-between cursor-pointer"
          >
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Media, links, and docs
            </span>
            <span className="flex items-center gap-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
              {totalSharedCount}
              <ChevronRight size={16} />
            </span>
          </button>

          {mediaItems.length > 0 ? (
            <div className="flex items-center gap-1.5 px-5 pt-3 overflow-x-auto no-scrollbar">
              {mediaItems.slice(0, 8).map((item, idx) => (
                <button
                  key={`${item.filePath}-${idx}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onOpenMediaPreview(mediaItems, idx);
                  }}
                  className="w-[74px] h-[74px] rounded-xl overflow-hidden shrink-0 relative bg-zinc-200 dark:bg-zinc-800 cursor-pointer"
                >
                  {item.isImg ? (
                    <AuthImage
                      src={item.filePath}
                      fileName={item.fileName}
                      priority={FilePriority.CHAT_IMAGE}
                      scope={chatScope}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <>
                      <AuthVideo
                        src={item.filePath}
                        fileName={item.fileName}
                        contentType={item.contentType}
                        priority={FilePriority.CHAT_AUDIO_VIDEO}
                        scope={chatScope}
                        controls={false}
                        compact
                        muted
                        playsInline
                        preload="auto"
                        className="w-full h-full object-cover pointer-events-none"
                      />
                      <div className="absolute inset-0 bg-black/25 flex items-center justify-center pointer-events-none">
                        <Play size={16} className="text-white fill-white drop-shadow" />
                      </div>
                    </>
                  )}
                </button>
              ))}
              {mediaItems.length > 8 && (
                <button
                  type="button"
                  onClick={() => openSharedWithTab('media')}
                  className="w-[74px] h-[74px] rounded-xl shrink-0 bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 cursor-pointer"
                  aria-label="View all media"
                >
                  <ChevronRight size={22} />
                </button>
              )}
            </div>
          ) : (
            <div className="px-5 pt-2.5 flex items-center gap-4 text-xs text-zinc-400">
              <button type="button" onClick={() => openSharedWithTab('docs')} className="hover:text-[#00A884] cursor-pointer">
                Docs: {docItems.length}
              </button>
              <button type="button" onClick={() => openSharedWithTab('links')} className="hover:text-[#00A884] cursor-pointer">
                Links: {linkItems.length}
              </button>
            </div>
          )}
        </section>

        {/* Group Members Card */}
        {isGroup && (
          <section className="bg-white dark:bg-[#111B21] py-2 shadow-sm">
            <div className="px-5 py-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
                {sortedParticipants.length} member{sortedParticipants.length === 1 ? '' : 's'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setSubView('addMembers');
              }}
              className="w-full px-5 py-2.5 flex items-center gap-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer"
            >
              <div
                style={{ backgroundColor: '#00A884' }}
                className="w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0"
              >
                <UserPlus size={18} />
              </div>
              <span className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                Add members
              </span>
            </button>

            <div className="flex flex-col">
              {sortedParticipants.map((p: any, idx: number) => {
                const pId = Number(p.personId ?? p.PersonId ?? p.id ?? p.Id ?? idx);
                const isMe = pId === Number(currentUserId);
                const person = availablePersons.find((ap) => Number(ap.id ?? ap.Id) === pId);
                const name = isMe
                  ? 'You'
                  : person?.name || person?.Name || p.fullName || p.FullName || `User #${pId}`;
                const img =
                  person?.imageUrl ||
                  person?.ImageUrl ||
                  person?.profileImageUrl ||
                  person?.ProfileImageUrl ||
                  p.profileImageUrl ||
                  p.ProfileImageUrl ||
                  p.imageUrl ||
                  p.ImageUrl ||
                  '';
                const isAdmin = Boolean(p.isAdmin ?? p.IsAdmin);
                const isOnline = isMe || onlineUsers.has(pId) || Boolean(p.isOnline ?? p.IsOnline);

                return (
                  <div
                    key={pId}
                    onClick={() => {
                      if (!isMe && !isEditingGroupChat) {
                        onOpenDirectChat(pId, name);
                      }
                    }}
                    className={`px-5 py-2.5 flex items-center gap-3.5 transition-colors ${
                      !isMe && !isEditingGroupChat ? 'hover:bg-zinc-50 dark:hover:bg-zinc-800/60 cursor-pointer' : ''
                    }`}
                  >
                    <div className="relative w-10 h-10 shrink-0">
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-sm font-bold text-zinc-600 dark:text-zinc-300">
                        {img ? (
                          <AuthImage
                            src={img}
                            alt={name}
                            className="w-full h-full object-cover"
                            priority={FilePriority.LOW}
                            fallback={<span>{name.charAt(0).toUpperCase()}</span>}
                          />
                        ) : (
                          name.charAt(0).toUpperCase()
                        )}
                      </div>
                      {isOnline && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#00A884] border-2 border-white dark:border-[#111B21]" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {name}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {isOnline ? 'Online' : 'Offline'}
                      </p>
                    </div>

                    {isAdmin && (
                      <span className="px-2 py-0.5 rounded-md bg-[#D9FDD3] text-[#005C4B] dark:bg-[#0A332C] dark:text-[#25D366] text-[10px] font-bold shrink-0">
                        Group admin
                      </span>
                    )}

                    {isEditingGroupChat && !isMe && (
                      <button
                        type="button"
                        disabled={isManagingParticipants}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveParticipant(pId);
                        }}
                        className="p-2 rounded-full text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                        title="Remove member"
                      >
                        <UserMinus size={16} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Groups in Common Card (for direct chats) */}
        {!isGroup && groupsInCommon.length > 0 && (
          <section className="bg-white dark:bg-[#111B21] py-2 shadow-sm">
            <p className="px-5 py-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
              {groupsInCommon.length} group{groupsInCommon.length === 1 ? '' : 's'} in common
            </p>
            {groupsInCommon.map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                  onOpenGroupChat(group);
                }}
                className="w-full px-5 py-2.5 flex items-center gap-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 shrink-0">
                  {group.imageUrl ? (
                    <AuthImage
                      src={group.imageUrl}
                      alt={group.name}
                      className="w-full h-full object-cover"
                      priority={FilePriority.LOW}
                      fallback={<Users size={18} />}
                    />
                  ) : (
                    <Users size={18} />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {group.name}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                    {group.participants?.length || 0} members
                  </p>
                </div>
                <ChevronRight size={16} className="text-zinc-400 shrink-0" />
              </button>
            ))}
          </section>
        )}

        {/* Actions Card */}
        <section className="bg-white dark:bg-[#111B21] py-1 shadow-sm divide-y divide-zinc-100 dark:divide-zinc-800/70">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onExportChat();
            }}
            className="w-full px-5 py-3.5 flex items-center gap-4 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer"
          >
            <Download size={19} className="text-zinc-500 dark:text-zinc-400" />
            <span className="text-[15px] font-medium">Export chat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onDeleteChat();
            }}
            className="w-full px-5 py-3.5 flex items-center gap-4 text-rose-600 dark:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
          >
            <Trash2 size={19} />
            <span className="text-[15px] font-medium">
              {isGroup ? 'Delete group' : 'Delete chat'}
            </span>
          </button>
        </section>
      </div>
    </motion.div>
  );
}
