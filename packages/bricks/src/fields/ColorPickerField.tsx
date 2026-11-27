import React, { useState } from 'react';

const QUICK_SWATCHES = ['#0071E3', '#E11D48', '#F97316', '#34C759', '#5856D6', '#1D1D1F', '#FF9F0A', '#FFFFFF'];

interface ColorPickerFieldProps {
  label: string;
  fieldKey: string;
  value?: string;
  onChange: (value: string) => void;
}

/**
 * Compact Apple-style Inspector color row:
 * Single calm horizontal line at rest (Label + Color Orb + Value/Theme pill).
 * Clicking expands the curated swatch palette & HEX input on demand — zero rainbow clutter.
 */
export const ColorPickerField: React.FC<ColorPickerFieldProps> = ({
  label,
  fieldKey,
  value = '',
  onChange,
}) => {
  const [expanded, setExpanded] = useState(false);
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : '#0071E3';
  const hasCustom = value.trim().length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Single Compact Horizontal Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingRight: 26,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 600, color: '#3a3a3c', whiteSpace: 'nowrap' }}>
          {label}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title="点击展开或收起色板"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: 26,
              padding: '0 8px 0 4px',
              borderRadius: 9999,
              border: '1px solid rgba(0, 0, 0, 0.1)',
              backgroundColor: '#ffffff',
              cursor: 'pointer',
              boxShadow: '0 0.5px 1px rgba(0, 0, 0, 0.04)',
            }}
          >
            <span
              style={{
                width: 16,
                height: 16,
                borderRadius: 9999,
                background: hasCustom
                  ? safeHex
                  : 'conic-gradient(from 0deg, #0071e3, #5856d6, #ff3b30, #ff9f0a, #34c759, #0071e3)',
                border: '1px solid rgba(0, 0, 0, 0.14)',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontSize: 11,
                fontWeight: 500,
                color: hasCustom ? '#1d1d1f' : '#6e6e73',
                fontVariantNumeric: 'tabular-nums',
                fontFamily: hasCustom
                  ? 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace'
                  : 'inherit',
              }}
            >
              {hasCustom ? value.trim().toUpperCase() : '跟随主题'}
            </span>
          </button>

          {hasCustom && (
            <button
              type="button"
              onClick={() => onChange('')}
              title="恢复跟随品牌主题"
              style={{
                border: 0,
                background: 'transparent',
                color: '#0071e3',
                fontSize: 11,
                fontWeight: 500,
                padding: '0 2px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              重置
            </button>
          )}
        </div>
      </div>

      {/* Expandable Swatches + Custom HEX Input */}
      {expanded && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: 10,
            borderRadius: 11,
            backgroundColor: '#ffffff',
            border: '1px solid rgba(0, 0, 0, 0.08)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <label
              title="系统拾色器"
              style={{
                position: 'relative',
                width: 24,
                height: 24,
                borderRadius: 9999,
                backgroundColor: safeHex,
                border: '1px solid rgba(0, 0, 0, 0.15)',
                cursor: 'pointer',
                flexShrink: 0,
                overflow: 'hidden',
              }}
            >
              <input
                aria-label={label}
                data-color-field={fieldKey}
                type="color"
                value={safeHex}
                onChange={(e) => onChange(e.target.value.toUpperCase())}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  opacity: 0,
                  cursor: 'pointer',
                }}
              />
            </label>
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="#0071E3"
              style={{
                flex: 1,
                minWidth: 0,
                height: 26,
                padding: '0 8px',
                borderRadius: 7,
                border: '1px solid rgba(0, 0, 0, 0.1)',
                backgroundColor: '#f5f5f7',
                color: '#1d1d1f',
                fontSize: 11.5,
                fontVariantNumeric: 'tabular-nums',
                fontFamily: 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {QUICK_SWATCHES.map((hex) => {
              const active = value.trim().toUpperCase() === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  onClick={() => onChange(hex)}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 9999,
                    backgroundColor: hex,
                    border: active ? '2px solid #0071e3' : '1px solid rgba(0, 0, 0, 0.16)',
                    boxShadow: active ? '0 0 0 2px rgba(0, 113, 227, 0.18)' : 'none',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
