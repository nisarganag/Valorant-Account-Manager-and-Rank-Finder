export interface ElectronAPI {
  saveAccounts: (encryptedData: string) => Promise<{ success: boolean; error?: string }>;
  loadAccounts: () => Promise<{ success: boolean; data?: string | null; error?: string }>;
  saveMasterKey: (encryptedHash: string) => Promise<{ success: boolean; error?: string }>;
  loadMasterKey: () => Promise<{ success: boolean; data?: string | null; error?: string }>;
  saveRecoveryQuestion: (question: string, answer: string) => Promise<{ success: boolean; error?: string }>;
  loadRecoveryQuestion: () => Promise<{ success: boolean; question?: string | null; error?: string }>;
  recoverMasterPassword: (
    answer: string,
    newMasterHash: string,
    question: string,
    newAnswer: string
  ) => Promise<{ success: boolean; error?: string }>;
  fetchRank: (region: string, username: string, tag: string, apiKey?: string) => Promise<{ success: boolean; data?: any; error?: string }>;
  fetchRankHistory: (region: string, username: string, tag: string, apiKey?: string) => Promise<{ success: boolean; data?: any; error?: string }>;
  saveThemePreference: (theme: 'dark' | 'light') => Promise<{ success: boolean; error?: string }>;
  loadThemePreference: () => Promise<{ success: boolean; data?: string | null; error?: string }>;
  processExecutableFile: (base64Data: string, fileName?: string) => Promise<{
    success: boolean;
    accounts?: Array<{
      riotId: string;
      hashtag: string;
      username: string;
      password: string;
      region: string;
      hasSkins: boolean;
      currentRank: string;
    }>;
    error?: string;
    message?: string;
  }>;
  saveSettings: (encryptedData: string) => Promise<{ success: boolean; error?: string }>;
  loadSettings: () => Promise<{ success: boolean; data?: string | null; error?: string }>;
  saveRankHistory: (encryptedData: string) => Promise<{ success: boolean; error?: string }>;
  loadRankHistory: () => Promise<{ success: boolean; data?: string | null; error?: string }>;
  saveApiKey: (encryptedData: string) => Promise<{ success: boolean; error?: string }>;
  loadApiKey: () => Promise<{ success: boolean; data?: string | null; error?: string }>;
  saveEncryptionSalt: (salt: string) => Promise<{ success: boolean; error?: string }>;
  loadEncryptionSalt: () => Promise<{ success: boolean; data?: string | null; error?: string }>;

  checkForUpdates: () => Promise<{ success: boolean; data?: any; error?: string }>;
  downloadUpdate: () => Promise<{ success: boolean; error?: string }>;
  installUpdate: () => Promise<{ success: boolean; error?: string }>;
  getAppVersion: () => Promise<{ success: boolean; version?: string; error?: string }>;
  onUpdateStatus: (callback: (event: any, status: string) => void) => void;
  removeUpdateStatusListener: (callback: (event: any, status: string) => void) => void;
}

export interface Versions {
  node: () => string;
  chrome: () => string;
  electron: () => string;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
    versions: Versions;
  }
}
