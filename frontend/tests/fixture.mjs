// Generate small, self-contained text and image-only PDFs in memory.
export function fixture(name, image = false, text = 'Local test text') {
  const commands = image
    ? 'q 20 0 0 20 50 30 cm BI /W 1 /H 1 /CS /RGB /BPC 8 /F /AHx ID ff0000> EI Q'
    : 'BT /F1 ' + (text.length > 30 ? 4 : 12) + ' Tf 10 50 Td (' + text + ') Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + commands.length + ' >>\nstream\n' + commands + '\nendstream'
  ]
  let data = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = data.length
    data += (i + 1) + ' 0 obj\n' + body + '\nendobj\n'
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  const xref = data.length
  data += 'xref\n0 6\n0000000000 65535 f \n' + offsets.join('')
  data += 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF'
  return new File([data], name, { type: 'application/pdf' })
}
