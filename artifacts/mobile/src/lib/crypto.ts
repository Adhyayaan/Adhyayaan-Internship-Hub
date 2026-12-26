import { install } from 'react-native-quick-crypto';

// The web's chat encryption (lib/chat-crypto.ts) uses Web Crypto: globalThis.crypto.subtle, randomUUID and
// getRandomValues. react-native-quick-crypto provides them natively; install() puts them on the global.
// Imported first in app/_layout.tsx, before anything that loads chat-crypto.
install();
