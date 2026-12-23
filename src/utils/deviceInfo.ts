export interface CreateDeviceSessionDto {
  DeviceName: string | null;
  BrowserName: string | null;
  BrowserVersion: string | null;
  OperatingSystem: string | null;
  DeviceType: string | null;
  DeviceModel: string | null;
  IPAddress: string | null;
  CountryCode: string | null;
}

const detectBrowser = (ua: string): { name: string; version: string } => {
  const edg = ua.match(/Edg(?:A|iOS)?\/([\d.]+)/i);
  if (edg) return { name: 'Edge', version: edg[1] };

  const opr = ua.match(/(?:OPR|Opera)\/([\d.]+)/i);
  if (opr) return { name: 'Opera', version: opr[1] };

  const samsung = ua.match(/SamsungBrowser\/([\d.]+)/i);
  if (samsung) return { name: 'Samsung Internet', version: samsung[1] };

  const fx = ua.match(/(?:Firefox|FxiOS)\/([\d.]+)/i);
  if (fx) return { name: 'Firefox', version: fx[1] };

  const crios = ua.match(/CriOS\/([\d.]+)/i);
  if (crios) return { name: 'Chrome', version: crios[1] };

  const chrome = ua.match(/Chrome\/([\d.]+)/i);
  if (chrome && !/Chromium/i.test(ua)) return { name: 'Chrome', version: chrome[1] };

  const safari = ua.match(/Version\/([\d.]+).*Safari/i);
  if (safari) return { name: 'Safari', version: safari[1] };

  if (/Safari/i.test(ua)) return { name: 'Safari', version: 'Unknown' };

  return { name: 'Unknown Browser', version: '0.0' };
};

const detectOperatingSystem = (ua: string, platform: string): string => {
  if (/Windows NT 10\.0/i.test(ua)) return 'Windows 10/11';
  if (/Windows NT 6\.3/i.test(ua)) return 'Windows 8.1';
  if (/Windows NT 6\.2/i.test(ua)) return 'Windows 8';
  if (/Windows NT 6\.1/i.test(ua)) return 'Windows 7';
  if (/Windows/i.test(ua)) return 'Windows';

  const androidMatch = ua.match(/Android\s([\d.]+)/i);
  if (androidMatch) return `Android ${androidMatch[1]}`;
  if (/Android/i.test(ua)) return 'Android';

  const iosMatch = ua.match(/(?:iPhone|CPU(?:\siPhone)?)\sOS\s([\d_]+)/i);
  if (iosMatch) return `iOS ${iosMatch[1].replace(/_/g, '.')}`;
  if (/iPad/i.test(ua)) {
    const ipadMatch = ua.match(/OS\s([\d_]+)/i);
    return ipadMatch ? `iPadOS ${ipadMatch[1].replace(/_/g, '.')}` : 'iPadOS';
  }

  const macMatch = ua.match(/Mac OS X\s([\d_]+)/i);
  if (macMatch) return `macOS ${macMatch[1].replace(/_/g, '.')}`;
  if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) return 'macOS';

  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Linux/i.test(ua) || /Linux/i.test(platform)) return 'Linux';

  return platform || 'Unknown OS';
};

const detectDeviceType = (ua: string): string => {
  if (/iPad|Tablet|PlayBook|Silk|(android(?!.*mobile))/i.test(ua)) {
    return 'Tablet';
  }
  if (/Mobile|iPhone|iPod|Android.*Mobile|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return 'Mobile';
  }
  return 'Desktop';
};

const detectDeviceModel = (ua: string, platform: string, deviceType: string): string => {
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/iPod/i.test(ua)) return 'iPod';
  if (/Macintosh/i.test(ua)) return 'Macintosh';

  const androidModel = ua.match(/Android\s[\d.]+;\s([^;)]+?)(?:\sBuild\/|[;)])/i);
  if (androidModel && androidModel[1] && !/^(wv|U|Mobile)$/i.test(androidModel[1].trim())) {
    return androidModel[1].trim();
  }

  if (/Win64|WOW64|Windows/i.test(ua) || /Win/i.test(platform)) {
    return 'Windows PC';
  }
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Linux/i.test(ua) || /Linux/i.test(platform)) return `Linux ${deviceType}`;

  return platform || deviceType;
};

export const getCreateDeviceSessionDto = (): CreateDeviceSessionDto => {
  if (typeof navigator === 'undefined') {
    return {
      DeviceName: 'Web Client',
      BrowserName: 'Browser',
      BrowserVersion: '0.0',
      OperatingSystem: 'Unknown',
      DeviceType: 'Desktop',
      DeviceModel: 'PC',
      IPAddress: null,
      CountryCode: null,
    };
  }

  const ua = navigator.userAgent || '';
  const uaData = (navigator as any).userAgentData;
  const platform = uaData?.platform || navigator.platform || '';

  const browser = detectBrowser(ua);
  const operatingSystem = detectOperatingSystem(ua, platform);
  let deviceType = detectDeviceType(ua);
  if (uaData?.mobile === true && deviceType === 'Desktop') {
    deviceType = 'Mobile';
  }
  const deviceModel = detectDeviceModel(ua, platform, deviceType);
  const deviceName = `${deviceModel} - ${browser.name}`;

  return {
    DeviceName: deviceName,
    BrowserName: browser.name,
    BrowserVersion: browser.version,
    OperatingSystem: operatingSystem,
    DeviceType: deviceType,
    DeviceModel: deviceModel,
    IPAddress: null,
    CountryCode: null,
  };
};

export const getDeviceSessionHeaders = (): Record<string, string> => {
  const dto = getCreateDeviceSessionDto();
  const headers: Record<string, string> = {};

  if (dto.DeviceName) headers['DeviceName'] = dto.DeviceName;
  if (dto.BrowserName) headers['BrowserName'] = dto.BrowserName;
  if (dto.BrowserVersion) headers['BrowserVersion'] = dto.BrowserVersion;
  if (dto.OperatingSystem) headers['OperatingSystem'] = dto.OperatingSystem;
  if (dto.DeviceType) headers['DeviceType'] = dto.DeviceType;
  if (dto.DeviceModel) headers['DeviceModel'] = dto.DeviceModel;

  // IPAddress and CountryCode are intentionally left null (omitted from HTTP headers)
  return headers;
};
