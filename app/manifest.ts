import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '每日預算帳本',
    short_name: '每日預算',
    description: '每天還能花多少、預算自動分配、載具與帳戶一次管理',
    start_url: '/',
    display: 'standalone',
    background_color: '#f6f3ee',
    theme_color: '#b8a48c',
    lang: 'zh-Hant',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
