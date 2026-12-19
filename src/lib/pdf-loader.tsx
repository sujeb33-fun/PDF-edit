import * as pdfjsLib from 'pdfjs-dist';

// 設定 PDF.js 的 Worker 路徑
pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

// 快取已解析的 PDF 文件，避免切頁與匯出時重複解析同一個檔案
const pdfDocCache = new WeakMap<File, Promise<pdfjsLib.PDFDocumentProxy>>();

async function getCachedPdfDoc(file: File): Promise<pdfjsLib.PDFDocumentProxy> {
  const existing = pdfDocCache.get(file);
  if (existing) return existing;

  const docPromise = (async () => {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    return await loadingTask.promise;
  })();

  pdfDocCache.set(file, docPromise);
  return docPromise;
}

export async function loadPdfPage(file: File, pageNum: number = 1) {
  // 取得快取的 PDF 文件物件
  const pdfDoc = await getCachedPdfDoc(file);

  // 取得 PDF 總頁數與指定的頁碼物件
  const totalPages = pdfDoc.numPages;
  const page = await pdfDoc.getPage(pageNum);

  // 提高渲染比例至 2.5 倍（文字更銳利清晰；若想更銳利可改為 3）
  const viewport = page.getViewport({ scale: 2.5 });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');

  canvas.width = viewport.width;
  canvas.height = viewport.height;

  // 渲染 PDF 頁面內容至 Canvas
  if (context) {
    // 預先填入白底，避免 JPEG 透明處變成黑色
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: context,
      viewport: viewport,
    }).promise;
  }

  return {
    // 輸出高品質 JPEG，與 pdf-exporter.tsx 的 'JPEG' 格式一致，兼具清晰度與存檔速度
    canvasDataUrl: canvas.toDataURL('image/jpeg', 0.92),
    width: viewport.width,
    height: viewport.height,
    totalPages,
  };
}
