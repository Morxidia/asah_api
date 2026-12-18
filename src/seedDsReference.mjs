import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { Prisma, PrismaClient } from '@prisma/client'

const url = new URL(process.env.DATABASE_URL)
if (url.hostname !== 'sultaf-vps-local-pg' || url.pathname !== '/sultaf_replica'
    || process.env.SULTAF_LOCAL_DEMO_DATA !== '1') {
  throw new Error('Seeder hanya untuk database Docker latihan lokal.')
}
const data = JSON.parse(await readFile(process.argv[2], 'utf8'))
for (const [key, size] of Object.entries({ catalog: 61, recipes: 20, components: 211, stores: 16, offers: 436 })) {
  if (data[key]?.length !== size || data[key].some(row => !row.label_data?.includes('SINTETIS'))) {
    throw new Error('Paket DS tidak sesuai: ' + key)
  }
}
const db = new PrismaClient()
const normalize = value => value.normalize('NFKC').trim().toLocaleLowerCase('id').replace(/\s+/g, ' ')
const names = row => [row.nama_bahan, ...row.alias_nama.split('|')].map(normalize)
const decimal = value => value === '' ? null : value
const CONFIG_KEY = 'local.ds.reference.v1'
try {
  const summary = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(613061)) AS seed_lock`
    const config = await tx.pengaturan.findUnique({ where: { kunci: CONFIG_KEY } })
    const previous = config ? JSON.parse(config.nilai) : { bahan: [], toko: [] }
    const actor = await tx.user.findUniqueOrThrow({ where: { username: 'koki.lokal' } })
    const materials = await tx.bahanBaku.findMany()
    let createdMaterials = 0, createdStores = 0, createdLinks = 0, relinkedCartItems = 0
    const reference = { schemaVersion: 1, labelData: 'synthetic_demo', sourceSha256: data.source_sha256,
      bahan: [], toko: [], resep: [], penawaran: [] }
    for (const row of data.catalog) {
      const prior = previous.bahan.find(item => item.kodeDs === row.id_bahan)
      const linked = materials.filter(item => item.id === prior?.bahanId)
      const exact = materials.filter(item => normalize(item.nama) === normalize(row.nama_bahan))
      const aliases = materials.filter(item => names(row).includes(normalize(item.nama)))
      const candidates = linked.length ? linked : exact.length ? exact : aliases
      if (candidates.length > 1) throw new Error('Pemetaan bahan ambigu: ' + row.id_bahan)
      let material = candidates[0]
      if (!material) {
        // Generated opening balance: neither DS stock nor restaurant operational data.
        const amounts = data.components.filter(item => item.id_bahan === row.id_bahan && item.jumlah_untuk_porsi_dasar !== '')
        const average = amounts.length ? amounts.reduce((sum, item) => sum + Number(item.jumlah_untuk_porsi_dasar) / 10, 0) / amounts.length : 5
        const daily = Math.max(1, average * 40)
        const cover = 3 + createHash('sha256').update(row.id_bahan).digest()[0] % 4
        const qty = value => new Prisma.Decimal(row.dimensi_satuan === 'hitungan' ? Math.ceil(value) : value.toFixed(3))
        const stock = qty(daily * cover)
        material = await tx.bahanBaku.create({ data: { nama: row.nama_bahan, jenis: row.kategori,
          satuan: row.satuan_baku, stokTotal: stock, stokMinimum: qty(daily),
          ketahanan: ['daging', 'unggas', 'sayuran', 'buah'].includes(row.kategori) ? 'SEGAR' : 'AWET' } })
        await tx.stockMovement.create({ data: { bahanId: material.id, userId: actor.id, tipe: 'IN', jumlah: stock,
          catatan: 'SIMULASI LOKAL · saldo awal buatan untuk katalog DS ' + row.id_bahan + '; bukan stok dari DS/mitra' } })
        materials.push(material)
        createdMaterials++
      }
      if (reference.bahan.some(item => item.bahanId === material.id)) throw new Error('Dua kode DS terhubung ke bahan yang sama')
      reference.bahan.push({ kodeDs: row.id_bahan, bahanId: material.id, nama: material.nama,
        namaDs: row.nama_bahan, aliasNama: row.alias_nama.split('|'), spesifikasi: row.spesifikasi,
        satuan: material.satuan, satuanBaku: row.satuan_baku, dimensiSatuan: row.dimensi_satuan,
        jenis: row.kategori, labelData: row.label_data })
    }
    for (const row of data.stores) {
      const prior = previous.toko.find(item => item.kodeDs === row.id_toko)
      let store = prior ? await tx.toko.findUnique({ where: { id: prior.tokoId } }) : null
      if (!store) {
        const found = await tx.toko.findMany({ where: { nama: { equals: row.nama_toko, mode: 'insensitive' } } })
        if (found.length > 1) throw new Error('Pemetaan toko ambigu: ' + row.id_toko)
        store = found[0]
      }
      if (!store) {
        store = await tx.toko.create({ data: { nama: row.nama_toko, jenis: row.tipe_toko || 'SUPPLIER', status: true } })
        createdStores++
      }
      await tx.tokoAI.upsert({ where: { tokoId: store.id }, create: { tokoId: store.id, alamat: row.alamat, linkToko: row.link_maps, statusVerifikasi: 'DS_DEMO' }, update: { alamat: row.alamat, linkToko: row.link_maps } })
      reference.toko.push({ kodeDs: row.id_toko, tokoId: store.id, nama: store.nama, tipe: row.tipe_toko,
        alamat: row.alamat, kecamatan: row.kecamatan, kabKota: row.kab_kota, linkToko: row.link_maps, labelData: row.label_data })
    }
    const materialId = code => reference.bahan.find(item => item.kodeDs === code)?.bahanId
    const storeId = code => reference.toko.find(item => item.kodeDs === code)?.tokoId
    reference.resep = data.recipes.map(row => ({ kodeDs: row.recipe_id, nama: row.nama_menu,
      porsiDasar: row.porsi_dasar, satuan: row.satuan_porsi, labelData: row.label_data,
      komposisi: data.components.filter(item => item.recipe_id === row.recipe_id).map(item => ({
        bahanId: materialId(item.id_bahan), jumlah: decimal(item.jumlah_untuk_porsi_dasar), satuan: item.satuan,
        jumlahSumber: item.jumlah_sumber, satuanSumber: item.satuan_sumber, flagCleaning: item.flag_cleaning, labelData: item.label_data,
      })) }))
    for (const row of data.offers) {
      const bahanId = materialId(row.id_bahan), tokoId = storeId(row.id_toko)
      if (!bahanId || !tokoId) throw new Error('Referensi penawaran tidak ditemukan')
      reference.penawaran.push({ bahanId, tokoId, namaBahan: row.nama_bahan, namaToko: row.nama_toko,
        tanggalObservasi: row.tanggal_observasi_terakhir, ketersediaan: row.ketersediaan_observasi_terakhir,
        statusHarga: row.status_harga, fallbackHistoris: row.is_fallback_historis.toLowerCase() === 'true',
        tanggalHarga: row.tanggal_harga || null, umurHargaHari: row.umur_harga_hari === '' ? null : Number(row.umur_harga_hari),
        harga: decimal(row.harga_per_satuan), satuanHarga: row.satuan_harga,
        hargaBaku: decimal(row.harga_per_satuan_baku), satuanBaku: row.satuan_baku, catatan: row.catatan_harga, labelData: row.label_data })
      if (row.ketersediaan_observasi_terakhir === 'tersedia' && row.status_harga === 'TERBARU_VALID' && row.harga_per_satuan_baku !== '') {
        createdLinks += (await tx.bahanToko.createMany({ data: [{ bahanId, tokoId }], skipDuplicates: true })).count
      }
    }
    const changedCarts = new Set()
    for (const item of await tx.chatCartItem.findMany({ where: { materialId: null } })) {
      const term = normalize(item.materialName)
      const exact = reference.bahan.filter(row => [row.nama, row.namaDs].some(name => normalize(name) === term))
      const matches = exact.length ? exact : reference.bahan.filter(row => row.aliasNama.some(alias => normalize(alias) === term))
      if (matches.length !== 1) continue
      await tx.chatCartItem.update({ where: { id: item.id }, data: { materialId: matches[0].bahanId, materialName: matches[0].nama } })
      changedCarts.add(item.cartId);relinkedCartItems++
    }
    for (const id of changedCarts) await tx.chatCart.update({ where: { id }, data: {
      version: { increment: 1 }, telegramTicket: null, telegramCode: null, telegramExpiresAt: null } })
    await tx.pengaturan.upsert({ where: { kunci: CONFIG_KEY },
      create: { kunci: CONFIG_KEY, nilai: JSON.stringify(reference) }, update: { nilai: JSON.stringify(reference) } })
    return { createdMaterials, createdStores, createdLinks, relinkedCartItems,
      catalog: reference.bahan.length, recipes: reference.resep.length,
      components: reference.resep.reduce((sum, row) => sum + row.komposisi.length, 0), stores: reference.toko.length,
      offers: reference.penawaran.length, schemaChanged: false, sourceSha256: reference.sourceSha256 }
  }, { timeout: 120000 })
  console.log(JSON.stringify(summary))
} finally { await db.$disconnect() }
