import type { Prisma } from '@prisma/client'

const key = (text: string) => text.normalize('NFKC').trim().toLocaleLowerCase('id').replace(/\s+/g, ' ')

export async function materialCandidates(db: Pick<Prisma.TransactionClient, 'bahanBaku' | 'pengaturan'>, name: string) {
  const term = key(name)
  if (!term) return []
  const rows = await db.bahanBaku.findMany({
    where: { aktif: true }, orderBy: { id: 'asc' },
  })
  type Reference = { bahanId: number; namaDs: string; aliasNama: string[] }
  let references: Reference[] = []
  if (process.env.SULTAF_LOCAL_DEMO_DATA === '1') {
    const config = await db.pengaturan.findUnique({ where: { kunci: 'local.ds.reference.v1' } })
    try {
      const parsed = JSON.parse(config?.nilai ?? '{}')
      if (parsed.schemaVersion === 1 && parsed.labelData === 'synthetic_demo' && Array.isArray(parsed.bahan)) {
        references = parsed.bahan.filter((row: Reference) => Number.isInteger(row.bahanId)
          && typeof row.namaDs === 'string' && Array.isArray(row.aliasNama)
          && row.aliasNama.every(alias => typeof alias === 'string'))
      }
    } catch { /* Invalid optional demo metadata falls back to operational names. */ }
  }
  const source = (id: number) => references.find(row => row.bahanId === id)
  const exact = rows.filter(row => key(row.nama) === term || key(source(row.id)?.namaDs ?? '') === term)
  if (exact.length) return exact
  const aliases = rows.filter(row => source(row.id)?.aliasNama.some(alias => key(alias) === term))
  const contains = (name: string) => (' ' + key(name) + ' ').includes(' ' + term + ' ')
  const direct = rows.filter(row => contains(row.nama) || contains(source(row.id)?.namaDs ?? ''))
  return [...new Map([...direct, ...aliases].map(row => [row.id, row])).values()].slice(0,6)
}
