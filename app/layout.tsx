import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';
import { PigSvg } from '@/components/PigSvg';

export const metadata: Metadata = {
  title: '每日預算',
  description: '每天還能花多少、預算自動分配、載具與帳戶一次管理',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: '每日預算', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f6f3ee', colorScheme: 'light' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>
        {/* 開場畫面：HTML 一到就顯示，App 準備好再淡出 */}
        <div id="splash" aria-hidden="true">
          <div className="sp-art"><PigSvg mood="happy" size={150} className="sp-pig" /><img id="sp-img" alt="" /></div>
          <b>每日預算</b><span>今天也好好花錢</span>
        </div>
        <script dangerouslySetInnerHTML={{ __html: `window.__splashAt=Date.now();try{var m=localStorage.getItem('budget-mascot');if(m){var i=document.getElementById('sp-img');i.src=m;document.getElementById('splash').classList.add('has-img')}}catch(e){}setTimeout(function(){var s=document.getElementById('splash');if(s){s.classList.add('gone');setTimeout(function(){s.remove()},450)}},8000)` }} />
        {children}
        <Script id="sw" strategy="afterInteractive">{`if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}))}`}</Script>
      </body>
    </html>
  );
}
