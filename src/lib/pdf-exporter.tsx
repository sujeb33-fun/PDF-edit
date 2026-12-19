import jsPDF from 'jspdf';

export interface ExportPageItem {
  dataUrl: string;
  width: number;
  height: number;
}

export async function exportPagesToPdf(
  pages: ExportPageItem[],
  fileName: string,
  existingHandle?: any
) {
  if (pages.length === 0) return;

  // 將任意畫素尺寸等比例正規化為標準 A4 點數 (pt)，避免重複存檔越存越大
  const normalizeSize = (width: number, height: number) => {
    const isLandscape = width > height;
    const targetLongSide = 841.89; // A4 長邊 (pt)
    const targetShortSide = 595.28; // A4 短邊 (pt)
    const scale = isLandscape
      ? Math.min(targetLongSide / width, targetShortSide / height)
      : Math.min(targetShortSide / width, targetLongSide / height);

    return {
      pdfWidth: width * scale,
      pdfHeight: height * scale,
      orientation: (isLandscape ? 'landscape' : 'portrait') as 'landscape' | 'portrait',
    };
  };

  const firstSize = normalizeSize(pages[0].width, pages[0].height);
  const pdf = new jsPDF({
    orientation: firstSize.orientation,
    unit: 'pt',
    format: [firstSize.pdfWidth, firstSize.pdfHeight],
    compress: true,
  });

  pages.forEach((page, index) => {
    const { pdfWidth, pdfHeight, orientation } = normalizeSize(page.width, page.height);
    if (index > 0) {
      pdf.addPage([pdfWidth, pdfHeight], orientation);
    }
    pdf.addImage(page.dataUrl, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
  });

  const cleanBaseName = fileName.replace(/\.pdf$/i, '').trim() || '編輯後的PDF文件';
  const finalFileName = `${cleanBaseName}.pdf`;

  // 1. 若已經先跳出視窗選好位置，直接寫入該檔案（不會再重複跳視窗）
  if (existingHandle) {
    const blob = pdf.output('blob');
    const writable = await existingHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return;
  }

  // 2. 否則（例如按「儲存」）嘗試跳出 Windows「另存新檔」視窗
  if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: finalFileName,
        types: [
          {
            description: 'PDF 文件',
            accept: { 'application/pdf': ['.pdf'] },
          },
        ],
      });
      const blob = pdf.output('blob');
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return;
      }
      console.warn('無法開啟另存新檔視窗，改用瀏覽器直接下載：', err);
    }
  }

  // 3. 備援：一般瀏覽器下載
  pdf.save(finalFileName);
}
