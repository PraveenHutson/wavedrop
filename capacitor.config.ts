import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.wavedrop.app',
  appName: 'WaveDrop',
  webDir: 'dist',
  android: {
    backgroundColor: '#F4F7FC',
    allowMixedContent: false,
  },
}

export default config
