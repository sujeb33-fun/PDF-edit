import { fabric } from 'fabric';

export async function exportModifiedPdf(
  canvas: fabric.Canvas,
  fileName: string = 'edited_document.pdf'
) {
  if (!canvas) return;

  try {
    // 將 Fabric Canvas 匯出為圖片
    const dataUrl = canvas.toDataURL({
      format: 'png',
      quality: 1,
    });

    const width = canvas.getWidth();
    const height = canvas.getHeight();

    // 動態載入 jsPDF 防止 SSR 階段出錯
    const { default: jsPDF } = await import('jspdf');

    const pdf = new jsPDF({
      orientation: width > height ? 'landscape' : 'portrait',
      unit: 'px',
      format: [width, height],
    });

    pdf.addImage(dataUrl, 'PNG', 0, 0, width, height);
    
    // 取得 PDF 二進位資料陣列
    const arrayBuffer = pdf.output('arraybuffer');
    const pdfBytes = new Uint8Array(arrayBuffer);

    // 強制轉型為 Uint8Array 避免 TypeScript BlobPart 型別錯誤
   const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;

    const downloadName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    link.download = downloadName.startsWith('edited_') ? downloadName : `edited_${downloadName}`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('PDF 匯出失敗：', error);
    alert('PDF 匯出失敗，請重試。');
  }
}

// 導出同名函式供 CanvasArea 使用
export const exportCanvasToPdf = exportModifiedPdf;