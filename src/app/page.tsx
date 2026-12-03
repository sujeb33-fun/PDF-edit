'use client';

import { useState, useRef } from 'react';
import CanvasArea, { CanvasAreaRef } from '@/components/CanvasArea';

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [activeTool, setActiveTool] = useState<string>('select');
  const [fontFamily, setFontFamily] = useState<string>('標楷體');
  const [strokeColor, setStrokeColor] = useState<string>('#000000');
  const [fillColor, setFillColor] = useState<string>('#ff0000');
  
  // 1. 設定線條粗細 State（預設為 2px）
  const [strokeWidth, setStrokeWidth] = useState<number>(2);
  const [opacity, setOpacity] = useState<number>(0.4);

  const canvasRef = useRef<CanvasAreaRef>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  return (
    <div style={{ display: 'flex', width: '100vw', height: '100vh', backgroundColor: '#0f172a', color: '#ffffff', overflow: 'hidden' }}>
      {/* 左側邊欄 Control Panel */}
      <div style={{
        width: '280px',
        backgroundColor: '#1e293b',
        borderRight: '1px solid #334155',
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        zIndex: 10,
        boxShadow: '4px 0 15px rgba(0,0,0,0.3)',
        overflowY: 'auto'
      }}>
        <h2 style={{ fontSize: '18px', fontWeight: 'bold', borderBottom: '1px solid #334155', paddingBottom: '10px' }}>
          📄 PDF 編輯器
        </h2>

        {/* 檔案操作區 */}
        <div>
          <label style={{ display: 'block', fontSize: '12px', color: '#94a3b8', marginBottom: '8px' }}>
            檔案操作
          </label>
          <label style={{
            display: 'block',
            textAlign: 'center',
            backgroundColor: '#2563eb',
            color: '#ffffff',
            padding: '10px',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 600,
          }}>
            📁 開啟 PDF 檔案
            <input type="file" accept="application/pdf" onChange={handleFileChange} style={{ display: 'none' }} />
          </label>
          {file && (
            <p style={{ fontSize: '12px', color: '#38bdf8', marginTop: '8px', wordBreak: 'break-all' }}>
              已載入：{file.name}
            </p>
          )}
        </div>

        {/* 字型設定 */}
        <div>
          <label style={{ display: 'block', fontSize: '12px', color: '#94a3b8', marginBottom: '6px' }}>
            字型設定
          </label>
          <select
            value={fontFamily}
            onChange={(e) => setFontFamily(e.target.value)}
            style={{
              width: '100%',
              padding: '8px',
              borderRadius: '6px',
              backgroundColor: '#0f172a',
              color: '#ffffff',
              border: '1px solid #334155',
              fontSize: '14px'
            }}
          >
            <option value="標楷體">標楷體</option>
            <option value="新細明體">新細明體</option>
            <option value="微軟正黑體">微軟正黑體</option>
            <option value="Arial">Arial</option>
            <option value="Times New Roman">Times New Roman</option>
          </select>
        </div>

        {/* 色彩與線條設定 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 'bold' }}>色彩與線條</span>
          
          {/* 外框顏色 */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '14px' }}>外框線條：</span>
            <input
              type="color"
              value={strokeColor}
              onChange={(e) => setStrokeColor(e.target.value)}
              style={{ width: '36px', height: '36px', border: 'none', background: 'none', cursor: 'pointer' }}
            />
          </div>

          {/* 線條粗細：按鈕選擇器 (細 / 中 / 粗) */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#94a3b8', marginBottom: '6px' }}>
              線條粗細：
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              {[
                { label: '細 (1px)', value: 1 },
                { label: '中 (3px)', value: 3 },
                { label: '粗 (6px)', value: 6 },
              ].map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setStrokeWidth(item.value)}
                  style={{
                    flex: 1,
                    padding: '8px 0',
                    fontSize: '12px',
                    borderRadius: '6px',
                    border: '1px solid #334155',
                    backgroundColor: strokeWidth === item.value ? '#2563eb' : '#0f172a',
                    color: '#ffffff',
                    cursor: 'pointer',
                    fontWeight: strokeWidth === item.value ? 'bold' : 'normal',
                    transition: 'all 0.2s ease',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 圖形填滿 */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '14px' }}>圖形填滿：</span>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setFillColor('#ffffff00')}
                style={{
                  fontSize: '11px',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  border: '1px solid #ef4444',
                  backgroundColor: fillColor === '#ffffff00' ? '#ef4444' : 'transparent',
                  color: '#ffffff',
                  cursor: 'pointer'
                }}
              >
                無填滿
              </button>
              <input
                type="color"
                value={fillColor === '#ffffff00' ? '#ffffff' : fillColor}
                onChange={(e) => setFillColor(e.target.value)}
                style={{ width: '36px', height: '36px', border: 'none', background: 'none', cursor: 'pointer' }}
              />
            </div>
          </div>

          {/* 透明度 */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#94a3b8', marginBottom: '4px' }}>
              <span>透明度：</span>
              <span>{Math.round(opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={opacity}
              onChange={(e) => setOpacity(parseFloat(e.target.value))}
              style={{ width: '100%', cursor: 'pointer' }}
            />
          </div>
        </div>
      </div>

      {/* 右側畫布區域 */}
      <div style={{ flex: 1, height: '100vh', overflow: 'auto', backgroundColor: '#090d16', padding: '20px' }}>
        <CanvasArea
          ref={canvasRef}
          file={file}
          activeTool={activeTool}
          fontFamily={fontFamily}
          strokeColor={strokeColor}
          fillColor={fillColor}
          strokeWidth={strokeWidth}
          opacity={opacity}
        />
      </div>
    </div>
  );
}