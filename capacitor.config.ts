import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.wavedrop.app',
  appName: 'WaveDrop',
  webDir: 'dist',
  android: {
    backgroundColor: '#080D18',
    allowMixedContent: false,
  },
}

export default config
