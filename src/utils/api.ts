import axios from 'axios';

export const getBaseUrl = (): string => {
  return localStorage.getItem('api_base_url') || 'https://kv5zhpcr-7190.uks1.devtunnels.ms';
};
//https://kv5zhpcr-7190.uks1.devtunnels.ms
//https://q9l0xpmb-7190.uks1.devtunnels.ms/
export const saveBaseUrl = (url: string) => {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  localStorage.setItem('api_base_url', cleanUrl);
};

export const saveToken = (token: string) => {
  localStorage.setItem('auth_token', token);
};

export const saveBrowserId = (browserId: string) => {
  if (browserId && typeof browserId === 'string') {
    localStorage.setItem('browser_id', browserId.trim());
  }
};

export const getBrowserId = (): string | null => {
  return localStorage.getItem('browser_id');
};

export const clearBrowserId = () => {
  localStorage.removeItem('browser_id');
};

export const getToken = () => {
  const theme = localStorage.getItem('app_theme');
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  return localStorage.getItem('auth_token');
};

export const saveUserDetails = (details: any) => {
  localStorage.setItem('user_details', JSON.stringify(details));
};

export const getUserDetails = () => {
  const details = localStorage.getItem('user_details');
  return details ? JSON.parse(details) : null;
};

export const getAppNamesIdList = async () => {
  const response = await api.post('/Dashboard/GetAppNamesIdList');
  return response.data;
};

export const saveAppNamesList = (data: any) => {
  if (data && typeof data === 'object') {
    if ('data' in data && data.data) {
      localStorage.setItem('app_names_list', JSON.stringify(data.data));
      return;
    }
    if ('Data' in data && data.Data) {
      localStorage.setItem('app_names_list', JSON.stringify(data.Data));
      return;
    }
    if ('result' in data && data.result) {
      localStorage.setItem('app_names_list', JSON.stringify(data.result));
      return;
    }
    if ('Result' in data && data.Result) {
      localStorage.setItem('app_names_list', JSON.stringify(data.Result));
      return;
    }
  }
  localStorage.setItem('app_names_list', JSON.stringify(data));
};

export const getStoredAppNamesList = () => {
  const data = localStorage.getItem('app_names_list');
  if (!data) return null;
  try {
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed === 'object') {
      if ('data' in parsed && parsed.data) {
        return parsed.data;
      }
      if ('Data' in parsed && parsed.Data) {
        return parsed.Data;
      }
      if ('result' in parsed && parsed.result) {
        return parsed.result;
      }
      if ('Result' in parsed && parsed.Result) {
        return parsed.Result;
      }
    }
    return parsed;
  } catch (e) {
    return null;
  }
};

let serverTimeOffsetMs = 0;

export const updateServerTimeFromHeader = (headerDateStr?: string) => {
  if (!headerDateStr) return;
  const serverTime = new Date(headerDateStr).getTime();
  if (!isNaN(serverTime)) {
    serverTimeOffsetMs = serverTime - Date.now();
  }
};

export const getServerTime = (): Date => {
  return new Date(Date.now() + serverTimeOffsetMs);
};

export const parseServerDate = (dateInput?: string | Date | number): Date => {
  if (!dateInput) return getServerTime();
  if (dateInput instanceof Date) return dateInput;
  if (typeof dateInput === 'number') return new Date(dateInput);
  
  let str = String(dateInput).trim();
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    str = str.replace(' ', 'T') + 'Z';
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? getServerTime() : d;
};

export const extractServerMessageData = (res: any) => {
  if (!res) return null;
  const target = res.data || res.result || res.message || res.Data || res.Result || res.Message || res;
  const id = (target.id || target.Id || res.id || res.Id)?.toString();
  const content = target.content ?? target.Content ?? res.content ?? res.Content;
  
  const rawSentAt = target.sentAt || target.SentAt || target.createdAt || target.CreatedAt || 
                    target.sentDate || target.SentDate || target.date || target.Date || 
                    res.sentAt || res.SentAt || res.createdAt || res.CreatedAt || 
                    res._serverHeaderDate || target._serverHeaderDate;
  
  const parsedDate = parseServerDate(rawSentAt);
  const sentAt = parsedDate.toISOString();
  const formattedTime = parsedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const replyToMessageId = target.replyToMessageId || target.ReplyToMessageId || res.replyToMessageId || res.ReplyToMessageId;
  const replyTo = target.replyTo || target.ReplyTo || res.replyTo || res.ReplyTo;
  const attachments = target.attachments || target.Attachments || res.attachments || res.Attachments;
  const type = target.type ?? target.Type ?? res.type ?? res.Type;
  const senderPersonId = target.senderPersonId || target.SenderPersonId || res.senderPersonId || res.SenderPersonId;
  const senderName = target.senderName || target.SenderName || res.senderName || res.SenderName;

  return {
    id,
    content,
    sentAt,
    time: formattedTime,
    replyToMessageId,
    replyTo,
    attachments,
    type,
    senderPersonId,
    senderName,
    raw: target
  };
};

export const api = axios.create({
  get baseURL() {
    return getBaseUrl() + '/Home_Security';
  }
});

api.interceptors.request.use((config) => {
  config.baseURL = getBaseUrl() + '/Home_Security';
  const token = getToken();
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  const browserId = getBrowserId();
  if (browserId) {
    config.headers['X-Browser-Id'] = browserId;
  }
  config.headers['accept'] = '*/*';
  return config;
}, (error) => {
  return Promise.reject(error);
});

api.interceptors.response.use(
  (response) => {
    const headers = response.headers as any;
    const dateHeader = headers?.['date'] || (typeof headers?.get === 'function' ? headers.get('date') : undefined);
    if (dateHeader) {
      updateServerTimeFromHeader(dateHeader);
    }
    if (response.data && typeof response.data === 'object' && dateHeader) {
      if (!response.data._serverHeaderDate) {
        response.data._serverHeaderDate = dateHeader;
      }
    }
    return response;
  },
  (error) => {
    const headers = error.response?.headers as any;
    const dateHeader = headers?.['date'] || (typeof headers?.get === 'function' ? headers.get('date') : undefined);
    if (dateHeader) {
      updateServerTimeFromHeader(dateHeader);
    }
    return Promise.reject(error);
  }
);

export const loginUser = async (userName: string, password: string) => {
  const response = await api.get('/User/Login', {
    params: { userName, password },
  });
  return response.data;
};

export const fetchAndSaveBrowserId = async (): Promise<string | null> => {
  const response = await api.get('/User/GetBrowserId', {
    headers: {
      accept: '*/*',
    },
  });
  const raw = response.data;
  let browserId = '';
  if (typeof raw === 'string') {
    browserId = raw;
  } else if (raw && typeof raw === 'object') {
    browserId = String(
      raw.browserId ??
      raw.BrowserId ??
      raw.data?.browserId ??
      raw.data?.BrowserId ??
      raw.Data?.browserId ??
      raw.Data?.BrowserId ??
      raw.data ??
      raw.Data ??
      raw.result ??
      raw.Result ??
      ''
    );
  }
  if (browserId && browserId !== 'undefined' && browserId !== 'null') {
    saveBrowserId(browserId);
    return browserId.trim();
  }
  return null;
};

export const verifyAuthCode = async (authCode: string) => {
  const response = await api.post(`/User/VerifyAuthCode?authCode=${encodeURIComponent(authCode)}`);
  return response.data;
};

export const refreshToken = async () => {
  const response = await api.post('/User/RefreshToken');
  return response.data;
};

export const getAllLogs = async (page: number = 1, pageSize: number = 50) => {
  const response = await api.post('/Log/GetAllLogs', null, {
    params: { page, pageSize }
  });
  return response.data;
};

export const getAllLogsByDate = async (startDate: string, endDate: string, page: number = 1, pageSize: number = 50) => {
  const response = await api.post('/Log/GetAllLogsByDate', null, {
    params: { startDate, endDate, page, pageSize }
  });
  return response.data;
};

export const getAllDoorsByDoorType = async (doorType: number = 3) => {
  const response = await api.post('/Door/GetAllDoorsByDoorType', null, {
    params: { doorType }
  });
  return response.data;
};

export const getAllDoors = async () => {
  const response = await api.post('/Door/GetAllDoors');
  return response.data;
};

export const unlockDoor = async (id: number | string) => {
  const response = await api.put(`/Door/UnlockDoor?id=${id}`);
  return response.data;
};

export const lockDoor = async (id: number | string) => {
  const response = await api.put(`/Door/LockDoor?id=${id}`);
  return response.data;
};

export const updateDoor = async (door: any) => {
  const response = await api.put('/Door/UpdateDoor', door);
  return response.data;
};

export const getAllCameras = async () => {
  const response = await api.post('/Camera/GetAllCameras');
  return response.data;
};

export const changePassword = async (data: any) => {
  const response = await api.put('/User/ChangePassword', data);
  return response.data;
};

export const changeAuthCode = async (data: any) => {
  const response = await api.put('/User/ChangeAuthorizationCode', data);
  return response.data;
};

export const refreshLoginToken = async () => {
  const response = await api.post('/User/RefreshLoginToken');
  return response.data;
};

export const createDirectChat = async (recipientPersonId: number) => {
  const response = await api.post(`/Chat/CreateChat?recipientPersonId=${recipientPersonId}`);
  return response.data;
};

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = error => reject(error);
  });
};

export const createGroupChat = async (name: string, description: string, participantPersonIds: number[], imageFile: File | null) => {
  let imageUrl = "";
  if (imageFile) {
    imageUrl = await fileToBase64(imageFile);
  }

  const payload = {
    name,
    description,
    imageUrl,
    participantPersonIds
  };
  
  const response = await api.post(`/Chat/CreateGroupChat`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'accept': '*/*'
    }
  });
  return response.data;
};

export const getChatById = async (id: number) => {
  const response = await api.get(`/Chat/GetChatById?id=${id}`);
  return response.data;
};

export const getMyChats = async () => {
  const response = await api.get('/Chat/GetMyChats');
  return response.data;
};

export const removeParticipant = async (chatId: number, recipientId: number) => {
  const response = await api.put(`/Chat/RemoveParticipant?chatId=${chatId}&recipientId=${recipientId}`);
  return response.data;
};

export const addParticipants = async (chatId: number, personIds: number[]) => {
  const response = await api.post(`/Chat/AddParticipant?chatId=${chatId}`, { personIds });
  return response.data;
};

export const base64ToBlob = (base64Data: string, contentType: string = '') => {
  try {
    const sliceSize = 1024;
    const block = base64Data.split(";");
    const realData = block.length > 1 ? (block[1].includes(",") ? block[1].split(",")[1] : block[1]) : base64Data;
    
    // Ensure realData is a valid base64 (very basic check)
    if (!realData || realData.trim() === "") {
      return new Blob([''], { type: contentType });
    }

    const byteCharacters = atob(realData.replace(/\s/g, ''));
    const byteArrays = [];

    for (let offset = 0; offset < byteCharacters.length; offset += sliceSize) {
      const slice = byteCharacters.slice(offset, offset + sliceSize);

      const byteNumbers = new Array(slice.length);
      for (let i = 0; i < slice.length; i++) {
        byteNumbers[i] = slice.charCodeAt(i);
      }

      const byteArray = new Uint8Array(byteNumbers);
      byteArrays.push(byteArray);
    }

    return new Blob(byteArrays, { type: contentType });
  } catch (err) {
    console.error("base64ToBlob error:", err);
    return new Blob([''], { type: contentType });
  }
};

const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      resolve(reader.result as string);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

export const sendMessage = async (data: { chatId: number; content?: string; type: number; attachments: any[]; replyToMessageId?: number }) => {
  const formData = new FormData();
  formData.append('ChatId', data.chatId.toString());
  formData.append('Content', data.content || '');
  formData.append('Type', data.type.toString());
  formData.append('ReplyToMessageId', (data.replyToMessageId || 0).toString());

  // Also append with prefix sendMessageDto. for maximum model binder compatibility
  formData.append('sendMessageDto.ChatId', data.chatId.toString());
  formData.append('sendMessageDto.Content', data.content || '');
  formData.append('sendMessageDto.Type', data.type.toString());
  formData.append('sendMessageDto.ReplyToMessageId', (data.replyToMessageId || 0).toString());

  if (data.attachments && data.attachments.length > 0) {
    for (let i = 0; i < data.attachments.length; i++) {
      const att = data.attachments[i];
      let fileBlob: Blob;
      if (att.filePath && typeof att.filePath === 'string' && att.filePath.startsWith('data:')) {
        fileBlob = base64ToBlob(att.filePath, att.contentType);
      } else if (att.filePath instanceof Blob || att.filePath instanceof File) {
        fileBlob = att.filePath;
      } else {
        fileBlob = new Blob([''], { type: att.contentType || 'application/octet-stream' });
      }

      // Append with indices as requested: attachments[i].Field
      formData.append(`attachments[${i}].FileName`, att.fileName || 'file');
      formData.append(`attachments[${i}].FilePath`, fileBlob, att.fileName || 'file');
      formData.append(`attachments[${i}].Type`, (att.type || att.messageType || 0).toString());
      formData.append(`attachments[${i}].MessageType`, (att.type || att.messageType || 0).toString());
      formData.append(`attachments[${i}].FileSize`, (att.fileSize || 0).toString());
      formData.append(`attachments[${i}].ThumbnailPath`, att.thumbnailPath || '');
      
      // Also append to sendMessageDto.Attachments
      formData.append(`sendMessageDto.Attachments[${i}].FileName`, att.fileName || 'file');
      formData.append(`sendMessageDto.Attachments[${i}].FilePath`, fileBlob, att.fileName || 'file');
      formData.append(`sendMessageDto.Attachments[${i}].Type`, (att.type || att.messageType || 0).toString());
      formData.append(`sendMessageDto.Attachments[${i}].MessageType`, (att.type || att.messageType || 0).toString());
      formData.append(`sendMessageDto.Attachments[${i}].FileSize`, (att.fileSize || 0).toString());
      formData.append(`sendMessageDto.Attachments[${i}].ThumbnailPath`, att.thumbnailPath || '');
    }
  }

  const response = await api.post('/Message/SendMessage', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    }
  });
  return response.data;
};

export const editMessage = async (data: { messageId: number; content: string }) => {
  const response = await api.post('/Message/EditMessage', data);
  return response.data;
};

export const getChatMessages = async (chatId: number, page: number = 1, pageSize: number = 100) => {
  const response = await api.get(`/Message/GetChatMessages?chatId=${chatId}&page=${page}&pageSize=${pageSize}`);
  return response.data;
};

export const deleteMessage = async (messageId: number) => {
  const response = await api.post(`/Message/DeleteMessage?messageId=${messageId}`);
  return response.data;
};

export const getUnreadCount = async (chatId: number) => {
  const response = await api.get(`/Message/GetUnreadCount?chatId=${chatId}`);
  return response.data;
};

export const updateGroupChat = async (chatId: number, name?: string, description?: string, imageFile?: File | null) => {
  let imageUrl = "";
  if (imageFile) {
    imageUrl = await fileToBase64(imageFile);
  }

  const payload = {
    chatId,
    name: name || "",
    description: description || "",
    imageUrl
  };
  
  const response = await api.put(`/Chat/UpdateGroupChat`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'accept': '*/*'
    }
  });
  return response.data;
};

export const deleteChat = async (chatId: number) => {
  const response = await api.put(`/Chat/DeleteChat?chatId=${chatId}`);
  return response.data;
};

export const sendTypingStatus = async (chatId: number, action: string = 'typing') => {
  const response = await api.post(`/Message/Typing?chatId=${chatId}&action=${encodeURIComponent(action)}`);
  return response.data;
};

export const joinChatRoom = async (chatId: number) => {
  const response = await api.post(`/Chat/JoinChat?chatId=${chatId}`);
  return response.data;
};

export const getAllActions = async () => {
  const response = await api.post('/Action/GetAllActions', '');
  return response.data;
};

export const activateDeactivateAction = async (id: number) => {
  const response = await api.post(`/Action/ActivateDeactivateAction?id=${id}`, '');
  return response.data;
};

export const getAllExternals = async () => {
  const response = await api.post('/External/GetAllExternals', '');
  return response.data;
};

export const updateExternal = async (external: any) => {
  try {
    const response = await api.put('/External/UpdateExternal', external);
    return response.data;
  } catch (err) {
    try {
      const response = await api.post('/External/UpdateExternal', external);
      return response.data;
    } catch (err2) {
      const id = external.id ?? external.Id;
      const response = await api.post(`/External/ActivateDeactivateExternal?id=${id}`, '');
      return response.data;
    }
  }
};

export const activateDeactivateExternal = async (id: number | string, payload?: any) => {
  if (payload) {
    try {
      const response = await api.put('/External/UpdateExternal', payload);
      return response.data;
    } catch (e) {
      console.warn('UpdateExternal PUT failed, attempting ActivateDeactivateExternal fallback:', e);
    }
  }
  try {
    const response = await api.post(`/External/ActivateDeactivateExternal?id=${id}`, '');
    return response.data;
  } catch (err) {
    try {
      const response = await api.put(`/External/UpdateExternal`, payload || { id, isActive: false });
      return response.data;
    } catch (e) {
      const response = await api.put(`/External/ToggleExternal?id=${id}`);
      return response.data;
    }
  }
};

export const triggerExternal = async (id: number | string) => {
  const response = await api.post(`/External/TriggerExternal?id=${id}`, '');
  return response.data;
};

export const startCall = async (chatId: number, type: number) => {
  const response = await api.post('/Call/StartCall', { chatId, type });
  return response.data;
};

export const endCall = async (callId: number) => {
  const response = await api.post(`/Call/EndCall?callId=${callId}`, '');
  return response.data;
};

export const acceptCall = async (callId: number) => {
  const response = await api.post(`/Call/AcceptCall?callId=${callId}`, '');
  return response.data;
};

export const rejectCall = async (callId: number) => {
  const response = await api.post(`/Call/RejectCall?callId=${callId}`, '');
  return response.data;
};

export const getCallLogs = async (page: number = 1, pageSize: number = 50) => {
  const response = await api.get(`/Call/GetCallLogs`, {
    params: { page, pageSize }
  });
  return response.data;
};

export const getAllUtilities = async () => {
  const response = await api.post('/Utility/GetAllUtilities', '');
  return response.data;
};

export const createUtility = async (payload: {
  utilityName: string;
  utilityType: number;
  utilityComponent?: number | null;
  timeOut?: number | null;
  actionIds?: number[];
  maxWaterLevel?: number | null;
  minWaterLevel?: number | null;
}) => {
  const response = await api.post('/Utility/CreateUtility', payload, {
    headers: {
      'Content-Type': 'application/json',
      'accept': '*/*'
    }
  });
  return response.data;
};

export const updateUtility = async (payload: {
  id: number;
  utilityName: string;
  utilityId: string;
  utilityType: number;
  utilityComponent?: number | null;
  isActive: boolean;
  timeOut?: number | null;
  currentLevel?: number | null;
  voltageLevel?: number | null;
  powerConsumption?: number | null;
  powerConsumptionToday?: number | null;
  actionIds?: number[];
  currentWaterLevel?: number | null;
  maxWaterLevel?: number | null;
  minWaterLevel?: number | null;
}) => {
  const response = await api.put('/Utility/UpdateUtility', payload, {
    headers: {
      'Content-Type': 'application/json',
      'accept': '*/*'
    }
  });
  return response.data;
};

export const deleteUtility = async (utilityId: number | string) => {
  const response = await api.put(`/Utility/DeleteUtility?utilityId=${encodeURIComponent(String(utilityId))}`, '');
  return response.data;
};

export const getImageUrl = (img?: string) => {
  if (!img) return undefined;
  if (img.startsWith('data:') || img.startsWith('http://') || img.startsWith('https://')) return img;
  
  // Check if it's base64 encoded string but doesn't have the data prefix
  if (/^[a-zA-Z0-9+/=]+$/.test(img) && img.length > 100) {
    return `data:image/jpeg;base64,${img}`;
  }
  
  const normalized = img.replace(/\\/g, '/');
  const cleanPath = normalized.startsWith('/') ? normalized.slice(1) : normalized;
  return `${getBaseUrl()}/storage/${cleanPath}`;
};

