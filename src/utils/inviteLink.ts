import { Capacitor } from '@capacitor/core';

// Inside the Android app the page address is localhost, which means nothing to anyone else.
const origin = () => Capacitor.isNativePlatform()
  ? import.meta.env.VITE_PUBLIC_URL || 'https://splitshare.genrecai.com'
  : window.location.origin;

export const inviteLink = (code: string) => `${origin()}/join/${code}`;
