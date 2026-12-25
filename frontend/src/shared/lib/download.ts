/** Сохраняет файл, полученный из API, через ссылку для скачивания. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/** Имя файла, которое задал сервер. */
export const fileNameOf = (response: Response, fallback: string) =>
  /filename="([^"]+)"/.exec(
    response.headers.get('Content-Disposition') ?? '',
  )?.[1] ?? fallback;
