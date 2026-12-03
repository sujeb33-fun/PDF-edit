import * as pdfjsLib from 'pdfjs-dist';

// 設定 PDF.js 的 Worker 路徑
pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

export async function loadPdfPage(file: File, pageNum: number = 1) {
  // 將上傳的 File 轉為 ArrayBuffer
  const arrayBuffer = await file.arrayBuffer();
  
  // 載入 PDF 文件
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;

  // 取得 PDF 總頁數與指定的頁碼物件
  const totalPages = pdfDoc.numPages;
  const page = await pdfDoc.getPage(pageNum);

  // 設定渲染比例（預設 1.5 倍清晰度）
  const viewport = page.getViewport({ scale: 1.5 });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');

  canvas.width = viewport.width;
  canvas.height = viewport.height;

  // 渲染 PDF 頁面內容至 Canvas
  if (context) {
    await page.render({
      canvasContext: context,
      viewport: viewport,
    }).promise;
  }

  return {
    canvasDataUrl: canvas.toDataURL('image/png'),
    width: viewport.width,
    height: viewport.height,
    totalPages,
  };
}