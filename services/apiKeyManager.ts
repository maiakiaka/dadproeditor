
const STORAGE_KEY = 'dad_pro_gemini_keys';
const INDEX_KEY = 'dad_pro_gemini_key_index';
const FAILED_KEY = 'dad_pro_gemini_failed_keys';

// Simple obfuscation (not encryption, but hides keys from casual viewing)
const encode = (str: string): string => btoa(unescape(encodeURIComponent(str)));
const decode = (str: string): string => decodeURIComponent(escape(atob(str)));

export const getApiKeys = (): string[] => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const decoded = decode(raw);
        const keys: string[] = JSON.parse(decoded);
        return keys.filter(k => k.trim().length > 0);
    } catch {
        return [];
    }
};

export const saveApiKeys = (keys: string[]): void => {
    const cleaned = keys.map(k => k.trim()).filter(k => k.length > 0);
    if (cleaned.length === 0) {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(INDEX_KEY);
        localStorage.removeItem(FAILED_KEY);
        return;
    }
    const encoded = encode(JSON.stringify(cleaned));
    localStorage.setItem(STORAGE_KEY, encoded);
    // Reset index and failed keys when saving new set
    localStorage.setItem(INDEX_KEY, '0');
    localStorage.removeItem(FAILED_KEY);
};

export const hasApiKeys = (): boolean => {
    return getApiKeys().length > 0;
};

export const getNextApiKey = (): string => {
    const keys = getApiKeys();
    if (keys.length === 0) return '';
    
    let index = 0;
    try {
        index = parseInt(localStorage.getItem(INDEX_KEY) || '0', 10);
        if (isNaN(index) || index < 0 || index >= keys.length) index = 0;
    } catch {
        index = 0;
    }
    
    return keys[index];
};

export const markCurrentKeyFailed = (): string | null => {
    const keys = getApiKeys();
    if (keys.length === 0) return null;
    
    let currentIndex = 0;
    try {
        currentIndex = parseInt(localStorage.getItem(INDEX_KEY) || '0', 10);
        if (isNaN(currentIndex) || currentIndex < 0 || currentIndex >= keys.length) currentIndex = 0;
    } catch {
        currentIndex = 0;
    }

    // Track failed keys
    let failedSet: Set<number>;
    try {
        const raw = localStorage.getItem(FAILED_KEY);
        failedSet = raw ? new Set(JSON.parse(raw) as number[]) : new Set();
    } catch {
        failedSet = new Set();
    }
    
    failedSet.add(currentIndex);
    
    // All keys failed?
    if (failedSet.size >= keys.length) {
        localStorage.setItem(FAILED_KEY, JSON.stringify([...failedSet]));
        return null;
    }
    
    // Find next non-failed key
    let nextIndex = (currentIndex + 1) % keys.length;
    while (failedSet.has(nextIndex)) {
        nextIndex = (nextIndex + 1) % keys.length;
    }
    
    localStorage.setItem(INDEX_KEY, nextIndex.toString());
    localStorage.setItem(FAILED_KEY, JSON.stringify([...failedSet]));
    
    return keys[nextIndex];
};

export const resetFailedKeys = (): void => {
    localStorage.removeItem(FAILED_KEY);
};

// Rotate to next key after a successful call (round-robin distribution)
export const rotateToNextKey = (): void => {
    const keys = getApiKeys();
    if (keys.length <= 1) return;
    
    let currentIndex = 0;
    try {
        currentIndex = parseInt(localStorage.getItem(INDEX_KEY) || '0', 10);
        if (isNaN(currentIndex) || currentIndex < 0 || currentIndex >= keys.length) currentIndex = 0;
    } catch {
        currentIndex = 0;
    }
    
    const nextIndex = (currentIndex + 1) % keys.length;
    localStorage.setItem(INDEX_KEY, nextIndex.toString());
};

export const maskApiKey = (key: string): string => {
    if (key.length <= 8) return '••••••••';
    return key.substring(0, 4) + '••••••••' + key.substring(key.length - 4);
};
