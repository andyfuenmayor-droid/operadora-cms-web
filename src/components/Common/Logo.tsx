import React from 'react';
import { useTheme } from '../../context/ThemeContext';

interface LogoProps {
  className?: string;
  variant?: 'auto' | 'light' | 'dark';
}

export const Logo: React.FC<LogoProps> = ({ className = 'h-9 w-auto', variant = 'auto' }) => {
  const { isLight: themeIsLight } = useTheme();
  const isLight = variant === 'auto' ? themeIsLight : variant === 'light';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 240 60"
      fill="none"
      className={`${className} transition-all duration-200 select-none`}
    >
      <defs>
        <linearGradient id="cmsIndigoGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>

        <linearGradient id="cmsIndigoGradientDark" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
      </defs>

      <rect
        x="4"
        y="6"
        width="48"
        height="48"
        rx="12"
        fill={isLight ? 'url(#cmsIndigoGradient)' : 'rgba(79, 70, 229, 0.16)'}
        stroke={isLight ? 'none' : 'rgba(129, 140, 248, 0.35)'}
        strokeWidth="1.5"
      />

      <path
        d="M16 40V23C16 19.5 18.8 17 22 17C25 17 27.2 19.2 28 22C28.8 19.2 31 17 34 17C37.2 17 40 19.5 40 23V40"
        stroke={isLight ? '#FFFFFF' : 'url(#cmsIndigoGradientDark)'}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      <text
        x="66"
        y="28"
        fontFamily="'Inter', 'Plus Jakarta Sans', sans-serif"
        fontSize="19"
        fontWeight="700"
        fill={isLight ? '#0F172A' : '#FAFAFA'}
        letterSpacing="-0.025em"
      >
        Multibanca
      </text>

      <text
        x="66"
        y="46"
        fontFamily="'Inter', 'Plus Jakarta Sans', sans-serif"
        fontSize="14.5"
        fontWeight="600"
        fill={isLight ? '#4F46E5' : '#818CF8'}
        letterSpacing="0.01em"
      >
        Express · CMS
      </text>
    </svg>
  );
};

export default Logo;
