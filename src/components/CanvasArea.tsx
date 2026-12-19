'use client';

import { useEffect, useRef, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import { fabric } from 'fabric';
import { loadPdfPage } from '@/lib/pdf-loader';
import { exportPagesToPdf, ExportPageItem } from '../lib/pdf-exporter';

export interface CanvasAreaRef {
  handleSave: () => void;
  handleSaveAs: () => void;
}

interface CanvasAreaProps {
  file: globalThis.File | null;
  activeTool: string;
  fontFamily: string;
  strokeColor: string;
  fillColor: string;
  strokeWidth?: number;
  opacity?: number;
}

interface CachedPageData {
  canvasDataUrl: string;
  width: number;
  height: number;
}

const CanvasArea = forwardRef<CanvasAreaRef, CanvasAreaProps>(({
  file,
  activeTool,
  fontFamily,
  strokeColor,
  fillColor,
  strokeWidth = 2,
  opacity = 0.4,
}, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fabricCanvasRef = useRef<fabric.Canvas | null>(null);
  const clipboardRef = useRef<fabric.Object | null>(null);

  // 暫存每一頁的編輯物件（key: 頁碼, value: 該頁物件陣列）
  const pageObjectsRef = useRef<Record<number, any[]>>({});
  // 快取已解析過的 PDF 頁面背景（大幅加速切頁與存檔）
  const pageImageCacheRef = useRef<Record<number, CachedPageData>>({});
  // 記錄新檔案是否已完成首次自動縮放
  const hasAutoFittedRef = useRef<boolean>(false);

  // 頁碼與匯出狀態控制
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<string>('');

  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const isUndoRedoingRef = useRef<boolean>(false);

  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const baseWidthRef = useRef<number>(800);
  const baseHeightRef = useRef<number>(1130);

  // 把當前頁面的所有編輯物件存入 pageObjectsRef
  const saveCurrentPageObjects = useCallback(() => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    pageObjectsRef.current[currentPage] = canvas.getObjects().map((obj) => obj.toObject());
  }, [currentPage]);

  // 切換到指定頁碼（先保存當前頁面物件）
  const goToPage = useCallback((targetPage: number) => {
    if (isExporting) return;
    if (targetPage >= 1 && targetPage <= totalPages && targetPage !== currentPage) {
      saveCurrentPageObjects();
      setCurrentPage(targetPage);
    }
  }, [isExporting, totalPages, currentPage, saveCurrentPageObjects]);

  // 取得指定頁面的背景圖資料（優先讀快取）
  const getPdfPageData = useCallback(async (targetFile: globalThis.File, pageNum: number) => {
    const cached = pageImageCacheRef.current[pageNum];
    if (cached) {
      return { ...cached, totalPages };
    }
    const loaded = await loadPdfPage(targetFile, pageNum);
    pageImageCacheRef.current[pageNum] = {
      canvasDataUrl: loaded.canvasDataUrl,
      width: loaded.width,
      height: loaded.height,
    };
    return loaded;
  }, [totalPages]);

  // 高速且高清晰匯出：未編輯頁面跳過重繪，有編輯頁面使用 2 倍高解析度輸出
  const exportAllPages = useCallback(async (outputFileName: string, fileHandle?: any) => {
    if (!fabricCanvasRef.current || isExporting) return;

    // 先保存當前這一頁的編輯內容
    saveCurrentPageObjects();

    // 如果沒有載入 PDF，就只匯出目前的空白畫布
    if (!file) {
      const canvas = fabricCanvasRef.current;
      const prevZoom = canvas.getZoom();
      canvas.setZoom(1);
      canvas.setDimensions({ width: baseWidthRef.current, height: baseHeightRef.current });
      const dataUrl = canvas.toDataURL({
        format: 'jpeg',
        quality: 0.92,
        multiplier: 2,
      });
      canvas.setZoom(prevZoom);
      canvas.setDimensions({
        width: baseWidthRef.current * prevZoom,
        height: baseHeightRef.current * prevZoom,
      });
      await exportPagesToPdf(
        [{ dataUrl, width: baseWidthRef.current, height: baseHeightRef.current }],
        outputFileName,
        fileHandle
      );
      return;
    }

    setIsExporting(true);
    setExportProgress(`0/${totalPages}`);
    try {
      const pagesToExport: ExportPageItem[] = [];

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        setExportProgress(`${pageNum}/${totalPages}`);
        const { canvasDataUrl, width, height } = await getPdfPageData(file, pageNum);
        const savedObjs = pageObjectsRef.current[pageNum];

        // 沒有任何編輯物件的頁面，直接使用原本的圖片，不經過 Fabric 重繪
        if (!savedObjs || savedObjs.length === 0) {
          pagesToExport.push({
            dataUrl: canvasDataUrl,
            width,
            height,
          });
          continue;
        }

        // 有編輯物件的頁面，才建立離線畫布合成
        const offscreenEl = document.createElement('canvas');
        const offscreenCanvas = new fabric.StaticCanvas(offscreenEl, {
          width,
          height,
          backgroundColor: '#ffffff',
        });

        await new Promise<void>((resolve) => {
          fabric.Image.fromURL(canvasDataUrl, (img) => {
            if (!img) return resolve();
            offscreenCanvas.setBackgroundImage(img, () => resolve(), {
              scaleX: 1,
              scaleY: 1,
            });
          });
        });

        await new Promise<void>((resolve) => {
          fabric.util.enlivenObjects(
            savedObjs,
            (enlivenedObjects: fabric.Object[]) => {
              enlivenedObjects.forEach((obj) => offscreenCanvas.add(obj));
              resolve();
            },
            ''
          );
        });

        offscreenCanvas.renderAll();

        // 提升至 multiplier: 2、quality: 0.92，讓文字與線條更銳利清晰
        pagesToExport.push({
          dataUrl: offscreenCanvas.toDataURL({
            format: 'jpeg',
            quality: 0.92,
            multiplier: 2,
          }),
          width,
          height,
        });

        offscreenCanvas.dispose();

        // 讓出主執行緒，避免頁數多時瀏覽器判定卡住
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      setExportProgress('打包中...');
      await exportPagesToPdf(pagesToExport, outputFileName, fileHandle);
    } catch (err) {
      console.error('匯出 PDF 失敗：', err);
      alert('匯出 PDF 失敗，請稍後再試。');
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  }, [file, totalPages, isExporting, saveCurrentPageObjects, getPdfPageData]);

  const triggerSave = useCallback(() => {
    const name = file ? file.name : '編輯後的PDF文件.pdf';
    exportAllPages(name);
  }, [file, exportAllPages]);

  // 直接跳出 Windows「另存新檔」視窗（不再使用 prompt 輸入框）
  const triggerSaveAs = useCallback(async () => {
    if (isExporting) return;
    const defaultName = file ? `新檔案_${file.name}` : '另存新檔.pdf';
    const cleanDefault = `${defaultName.replace(/\.pdf$/i, '').trim()}.pdf`;

    if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: cleanDefault,
          types: [
            {
              description: 'PDF 文件',
              accept: { 'application/pdf': ['.pdf'] },
            },
          ],
        });
        await exportAllPages(handle.name || cleanDefault, handle);
        return;
      } catch (err: any) {
        // 使用者按取消，直接結束
        if (err?.name === 'AbortError') return;
        console.warn('無法開啟另存新檔視窗，改用一般下載：', err);
      }
    }

    // 備援：瀏覽器不支援 showSaveFilePicker 時才直接匯出下載
    await exportAllPages(cleanDefault);
  }, [file, isExporting, exportAllPages]);

  useImperativeHandle(ref, () => ({
    handleSave: triggerSave,
    handleSaveAs: triggerSaveAs,
  }));

  const updateUndoRedoStatus = useCallback(() => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
  }, []);

  const saveState = useCallback(() => {
    if (isUndoRedoingRef.current || !fabricCanvasRef.current) return;
    const canvas = fabricCanvasRef.current;
    const json = JSON.stringify(canvas.toJSON());
    const newHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
    newHistory.push(json);
    historyRef.current = newHistory;
    historyIndexRef.current = newHistory.length - 1;
    updateUndoRedoStatus();
  }, [updateUndoRedoStatus]);

  // 1. 初始化畫布
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = new fabric.Canvas(canvasRef.current, {
      width: 800,
      height: 1130,
      backgroundColor: '#ffffff',
    });
    fabricCanvasRef.current = canvas;

    const initialJson = JSON.stringify(canvas.toJSON());
    historyRef.current = [initialJson];
    historyIndexRef.current = 0;
    updateUndoRedoStatus();

    const handleSaveState = () => saveState();
    canvas.on('object:added', handleSaveState);
    canvas.on('object:modified', handleSaveState);
    canvas.on('object:removed', handleSaveState);

    return () => {
      canvas.off('object:added', handleSaveState);
      canvas.off('object:modified', handleSaveState);
      canvas.off('object:removed', handleSaveState);
      canvas.dispose();
    };
  }, [saveState, updateUndoRedoStatus]);

  // 更換新檔案時，清空舊檔案的頁碼、編輯暫存、背景快取與自動縮放標記
  useEffect(() => {
    pageObjectsRef.current = {};
    pageImageCacheRef.current = {};
    hasAutoFittedRef.current = false;
    setCurrentPage(1);
  }, [file]);

  // 2. 載入 PDF 並自動縮放符合畫面寬度
  useEffect(() => {
    if (!file || !fabricCanvasRef.current) return;

    const renderPdf = async () => {
      try {
        const { canvasDataUrl, width, height, totalPages: total } = await getPdfPageData(file, currentPage);
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        if (total) setTotalPages(total);
        baseWidthRef.current = width;
        baseHeightRef.current = height;

        // 依寬度自動計算最適合螢幕的縮放比例（避免大尺寸 PDF 爆版）
        const targetDisplayWidth = 800;
        const fitZoom = Math.min(Math.max(targetDisplayWidth / width, 0.2), 1.5);
        const appliedZoom = !hasAutoFittedRef.current ? fitZoom : zoomLevel;
        hasAutoFittedRef.current = true;

        setZoomLevel(appliedZoom);
        canvas.setDimensions({
          width: width * appliedZoom,
          height: height * appliedZoom,
        });
        canvas.setZoom(appliedZoom);

        isUndoRedoingRef.current = true;
        canvas.clear();
        canvas.setBackgroundColor('#ffffff', canvas.renderAll.bind(canvas));

        fabric.Image.fromURL(canvasDataUrl, (img) => {
          if (!img || !canvas) return;
          canvas.setBackgroundImage(
            img,
            () => {
              const savedObjs = pageObjectsRef.current[currentPage];
              const finishRender = () => {
                canvas.renderAll();
                isUndoRedoingRef.current = false;
                const currentJson = JSON.stringify(canvas.toJSON());
                historyRef.current = [currentJson];
                historyIndexRef.current = 0;
                updateUndoRedoStatus();
              };

              if (savedObjs && savedObjs.length > 0) {
                fabric.util.enlivenObjects(
                  savedObjs,
                  (enlivenedObjects: fabric.Object[]) => {
                    enlivenedObjects.forEach((obj) => canvas.add(obj));
                    finishRender();
                  },
                  ''
                );
              } else {
                finishRender();
              }
            },
            { scaleX: 1, scaleY: 1 }
          );
        });
      } catch (err) {
        isUndoRedoingRef.current = false;
        console.error('PDF 解析失敗：', err);
        alert('解析 PDF 失敗。');
      }
    };

    renderPdf();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, currentPage, updateUndoRedoStatus]);

  // 頁碼切換
  const handlePrevPage = () => goToPage(currentPage - 1);
  const handleNextPage = () => goToPage(currentPage + 1);

  const applyZoom = useCallback((newZoom: number) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const clampedZoom = Math.min(Math.max(newZoom, 0.2), 2.5);
    setZoomLevel(clampedZoom);

    canvas.setDimensions({
      width: baseWidthRef.current * clampedZoom,
      height: baseHeightRef.current * clampedZoom,
    });
    canvas.setZoom(clampedZoom);
    canvas.requestRenderAll();
  }, []);

  const handleZoomIn = () => applyZoom(zoomLevel + 0.15);
  const handleZoomOut = () => applyZoom(zoomLevel - 0.15);
  const handleZoomReset = () => {
    const targetDisplayWidth = 800;
    const fitZoom = Math.min(Math.max(targetDisplayWidth / baseWidthRef.current, 0.2), 1.5);
    applyZoom(fitZoom);
  };

  // 同步屬性：修復色彩與無填滿無反應問題
  useEffect(() => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const activeObj = canvas.getActiveObject();
    if (!activeObj) return;

    const actualFill = fillColor === '#ffffff00' || !fillColor ? 'transparent' : fillColor;

    if (activeObj.type === 'i-text' || activeObj.type === 'text') {
      if (fontFamily) (activeObj as any).set('fontFamily', fontFamily);
      if (strokeColor) activeObj.set('fill', strokeColor);
    } else {
      activeObj.set('fill', actualFill);
      if (strokeColor) activeObj.set('stroke', strokeColor);
      if (typeof strokeWidth === 'number' && !isNaN(strokeWidth)) {
        activeObj.set('strokeWidth', strokeWidth);
      }
      if (typeof opacity === 'number') activeObj.set('opacity', opacity);
    }
    canvas.requestRenderAll();
  }, [fillColor, strokeColor, strokeWidth, fontFamily, opacity]);

  // Undo / Redo
  const handleUndo = () => {
    if (historyIndexRef.current <= 0 || !fabricCanvasRef.current) return;
    isUndoRedoingRef.current = true;
    historyIndexRef.current -= 1;
    const targetState = historyRef.current[historyIndexRef.current];
    fabricCanvasRef.current.loadFromJSON(targetState, () => {
      fabricCanvasRef.current?.renderAll();
      isUndoRedoingRef.current = false;
      updateUndoRedoStatus();
    });
  };

  const handleRedo = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1 || !fabricCanvasRef.current) return;
    isUndoRedoingRef.current = true;
    historyIndexRef.current += 1;
    const targetState = historyRef.current[historyIndexRef.current];
    fabricCanvasRef.current.loadFromJSON(targetState, () => {
      fabricCanvasRef.current?.renderAll();
      isUndoRedoingRef.current = false;
      updateUndoRedoStatus();
    });
  };

  // 剪下 / 複製 / 貼上
  const handleCut = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const activeObject = canvas.getActiveObject();
    if (!activeObject) return;
    activeObject.clone((cloned: fabric.Object) => {
      clipboardRef.current = cloned;
      canvas.remove(activeObject);
      canvas.discardActiveObject();
      canvas.requestRenderAll();
    });
  };

  const handleCopy = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const activeObject = canvas.getActiveObject();
    if (!activeObject) return;
    activeObject.clone((cloned: fabric.Object) => {
      clipboardRef.current = cloned;
    });
  };

  const handlePaste = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || !clipboardRef.current) return;

    clipboardRef.current.clone((clonedObj: fabric.Object) => {
      canvas.discardActiveObject();
      clonedObj.set({
        left: (clonedObj.left || 0) + 15,
        top: (clonedObj.top || 0) + 15,
        evented: true,
      });

      if (clonedObj.type === 'activeSelection') {
        clonedObj.canvas = canvas;
        (clonedObj as fabric.ActiveSelection).forEachObject((obj) => {
          canvas.add(obj);
        });
        clonedObj.setCoords();
      } else {
        canvas.add(clonedObj);
      }

      if (clipboardRef.current?.top !== undefined) clipboardRef.current.top += 15;
      if (clipboardRef.current?.left !== undefined) clipboardRef.current.left += 15;

      canvas.setActiveObject(clonedObj);
      canvas.requestRenderAll();
    });
  };

  const addText = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const text = new fabric.IText('點擊輸入文字', {
      left: 150,
      top: 150,
      fontFamily: fontFamily || '標楷體',
      fontSize: 22,
      fill: strokeColor || '#000000',
      editable: true,
    });
    canvas.add(text);
    canvas.setActiveObject(text);
    setTimeout(() => {
      text.enterEditing();
      text.selectAll();
      canvas.requestRenderAll();
    }, 50);
  };

  const addRect = () => {
    if (!fabricCanvasRef.current) return;
    const actualFill = fillColor === '#ffffff00' || !fillColor ? 'transparent' : fillColor;
    const rect = new fabric.Rect({
      left: 200,
      top: 200,
      width: 150,
      height: 100,
      fill: actualFill,
      opacity: opacity,
      stroke: strokeColor || '#000000',
      strokeWidth: strokeWidth,
    });
    fabricCanvasRef.current.add(rect);
    fabricCanvasRef.current.setActiveObject(rect);
  };

  const addCircle = () => {
    if (!fabricCanvasRef.current) return;
    const actualFill = fillColor === '#ffffff00' || !fillColor ? 'transparent' : fillColor;
    const circle = new fabric.Circle({
      left: 250,
      top: 250,
      radius: 60,
      fill: actualFill,
      opacity: opacity,
      stroke: strokeColor || '#000000',
      strokeWidth: strokeWidth,
    });
    fabricCanvasRef.current.add(circle);
    fabricCanvasRef.current.setActiveObject(circle);
  };

  const btnBaseStyle: React.CSSProperties = {
    fontSize: '10px',
    padding: '2px 8px',
    borderRadius: '9999px',
    cursor: 'pointer',
    border: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    whiteSpace: 'nowrap',
    fontWeight: 600,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
      {/* 頂部選單 */}
      <div style={{
        position: 'fixed',
        top: '12px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 100,
        display: 'flex',
        flexDirection: 'row',
        flexWrap: 'nowrap',
        alignItems: 'center',
        gap: '6px',
        backgroundColor: 'rgba(15, 23, 42, 0.95)',
        padding: '5px 14px',
        borderRadius: '9999px',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.5)',
        color: '#ffffff',
        whiteSpace: 'nowrap',
        maxWidth: '95vw',
        overflowX: 'auto',
      }}>
        <div style={{ display: 'flex', gap: '4px', borderRight: '1px solid #334155', paddingRight: '6px' }}>
          <button
            onClick={triggerSave}
            disabled={isExporting}
            style={{ ...btnBaseStyle, backgroundColor: '#059669', color: '#ffffff', opacity: isExporting ? 0.6 : 1 }}
          >
            {isExporting ? `⏳ ${exportProgress}` : '💾 儲存'}
          </button>
          <button
            onClick={triggerSaveAs}
            disabled={isExporting}
            style={{ ...btnBaseStyle, backgroundColor: '#2563eb', color: '#ffffff', opacity: isExporting ? 0.6 : 1 }}
          >
            📋 另存
          </button>
        </div>

        {/* 頁碼下拉選擇控制 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', borderRight: '1px solid #334155', paddingRight: '6px' }}>
          <button
            onClick={handlePrevPage}
            disabled={currentPage <= 1 || isExporting}
            style={{ ...btnBaseStyle, backgroundColor: currentPage > 1 ? '#334155' : 'transparent', color: currentPage > 1 ? '#ffffff' : '#64748b' }}
          >
            ⬅️
          </button>
          <select
            value={currentPage}
            disabled={isExporting || totalPages <= 1}
            onChange={(e) => goToPage(Number(e.target.value))}
            aria-label="選擇頁數"
            style={{
              fontSize: '11px',
              color: '#38bdf8',
              backgroundColor: '#1e293b',
              border: '1px solid #475569',
              borderRadius: '9999px',
              padding: '1px 6px',
              fontWeight: 'bold',
              cursor: isExporting || totalPages <= 1 ? 'default' : 'pointer',
              outline: 'none',
            }}
          >
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
              <option key={pageNum} value={pageNum}>
                {pageNum} / {totalPages} 頁
              </option>
            ))}
          </select>
          <button
            onClick={handleNextPage}
            disabled={currentPage >= totalPages || isExporting}
            style={{ ...btnBaseStyle, backgroundColor: currentPage < totalPages ? '#334155' : 'transparent', color: currentPage < totalPages ? '#ffffff' : '#64748b' }}
          >
            ➡️
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '2px', borderRight: '1px solid #334155', paddingRight: '6px' }}>
          <button onClick={handleZoomOut} style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#ffffff' }}>🔍 -</button>
          <button onClick={handleZoomReset} title="符合視窗寬度" style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#93c5fd' }}>
            {Math.round(zoomLevel * 100)}%
          </button>
          <button onClick={handleZoomIn} style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#ffffff' }}>🔍 +</button>
        </div>

        <div style={{ display: 'flex', gap: '2px', borderRight: '1px solid #334155', paddingRight: '6px' }}>
          <button onClick={handleUndo} disabled={!canUndo} style={{ ...btnBaseStyle, backgroundColor: canUndo ? '#334155' : 'transparent', color: canUndo ? '#ffffff' : '#64748b' }}>↩️ 後退</button>
          <button onClick={handleRedo} disabled={!canRedo} style={{ ...btnBaseStyle, backgroundColor: canRedo ? '#334155' : 'transparent', color: canRedo ? '#ffffff' : '#64748b' }}>↪️ 前進</button>
        </div>

        <div style={{ display: 'flex', gap: '2px', borderRight: '1px solid #334155', paddingRight: '6px' }}>
          <button onClick={handleCut} style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#ffffff' }}>✂️ 剪下</button>
          <button onClick={handleCopy} style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#ffffff' }}>📋 複製</button>
          <button onClick={handlePaste} style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#ffffff' }}>📥 貼上</button>
        </div>

        <div style={{ display: 'flex', gap: '2px' }}>
          <button onClick={addText} style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#ffffff' }}>➕ 文字</button>
          <button onClick={addRect} style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#ffffff' }}>🟩 方形</button>
          <button onClick={addCircle} style={{ ...btnBaseStyle, backgroundColor: '#334155', color: '#ffffff' }}>⚪ 圓形</button>
        </div>
      </div>

      {/* PDF 畫布容器 */}
      <div style={{ marginTop: '50px', border: '1px solid #cbd5e1', borderRadius: '8px', backgroundColor: '#ffffff', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', overflow: 'hidden' }}>
        <canvas ref={canvasRef} />
      </div>
    </div>
  );
});

CanvasArea.displayName = 'CanvasArea';
export default CanvasArea;
