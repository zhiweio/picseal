/** 收集拖拽内容：支持整个文件夹（webkitGetAsEntry 递归遍历），回退为普通文件列表 */
export async function collectDroppedFiles(dt: DataTransfer): Promise<File[]> {
  const entryItems = Array.from(dt.items ?? []).map((item) =>
    typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null
  )
  if (entryItems.length === 0 || entryItems.every((entry) => entry === null)) {
    return Array.from(dt.files ?? [])
  }
  const files: File[] = []
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File | null>((resolve) =>
        (entry as FileSystemFileEntry).file(resolve, () => resolve(null))
      )
      if (file) files.push(file)
      return
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      const readBatch = (): Promise<FileSystemEntry[]> =>
        new Promise((resolve) => reader.readEntries((batch) => resolve(batch), () => resolve([])))
      let batch = await readBatch()
      while (batch.length > 0) {
        for (const child of batch) await walk(child)
        batch = await readBatch()
      }
    }
  }
  for (const entry of entryItems) {
    if (entry) await walk(entry)
  }
  return files
}

