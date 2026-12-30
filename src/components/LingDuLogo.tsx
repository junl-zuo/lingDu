import React, { useId } from 'react';

interface LingDuLogoProps {
  className?: string;
}

/**
 * 灵读（LingDu）专属品牌图标 —— 与姊妹产品「灵笔（LingBi）」共享
 * 深空幻夜底色 + 青蓝 / 紫罗兰 / 暖金流光色带美学。
 * 使用 React useId() 避免多个实例渲染时 SVG gradient ID 冲突导致隐身。
 */
export const LingDuLogo: React.FC<LingDuLogoProps> = ({ className = 'w-9 h-9' }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `lingdu-bg-${uid}`;
  const ribbonId = `lingdu-ribbon-${uid}`;
  const flameId = `lingdu-flame-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="灵读 Logo"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1c1638" />
          <stop offset="100%" stopColor="#0c0a18" />
        </linearGradient>
        <linearGradient id={ribbonId} x1="12" y1="14" x2="54" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38e8ff" />
          <stop offset="52%" stopColor="#8b6bff" />
          <stop offset="100%" stopColor="#f5b878" />
        </linearGradient>
        <linearGradient id={flameId} x1="32" y1="10" x2="32" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8cf9ff" />
          <stop offset="100%" stopColor="#8b6bff" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="15"
        stroke={`url(#${ribbonId})`}
        strokeOpacity="0.4"
        strokeWidth="1.5"
      />
      <path
        d="M14 25C14 23.3 15.4 22 17.1 22.2C22.4 22.8 27.6 24.6 31.2 28V48C27.4 44.9 22 43.2 16.6 42.7C15.1 42.5 14 41.3 14 39.8V25Z"
        stroke={`url(#${ribbonId})`}
        strokeWidth="2.8"
        strokeLinejoin="round"
        fill={`url(#${ribbonId})`}
        fillOpacity="0.16"
      />
      <path
        d="M50 25C50 23.3 48.6 22 46.9 22.2C41.6 22.8 36.4 24.6 32.8 28V48C36.6 44.9 42 43.2 47.4 42.7C48.9 42.5 50 41.3 50 39.8V25Z"
        stroke={`url(#${ribbonId})`}
        strokeWidth="2.8"
        strokeLinejoin="round"
        fill={`url(#${ribbonId})`}
        fillOpacity="0.16"
      />
      <path
        d="M32 10.5C34.2 14.2 36.4 16.6 36.4 19.4C36.4 21.8 34.4 23.7 32 23.7C29.6 23.7 27.6 21.8 27.6 19.4C27.6 16.6 29.8 14.2 32 10.5Z"
        fill={`url(#${flameId})`}
      />
    </svg>
  );
};
