import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
  className?: string;
}

/**
 * Lightweight, high-DPI canvas QR code renderer backed by `qrcode`.
 */
export const QrCodeCanvas: React.FC<QrCodeCanvasProps> = ({
  value,
  size = 152,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    void QRCode.toCanvas(canvas, value, {
      width: Math.round(size * dpr),
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f1419',
        light: '#ffffff',
      },
    });
  }, [size, value]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size, display: 'block' }}
      className={className}
      aria-label={`二维码 ${value}`}
    />
  );
};
