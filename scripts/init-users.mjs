import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { prisma } from '../src/prisma.ts'

const accounts = [
  { nama: 'Manajemen', username: 'manajemen', role: 'MANAJEMEN', password: 'manajemen12345' },
  { nama: 'Logistik', username: 'logistik', role: 'LOGISTIK', password: 'logistik12345' },
  { nama: 'Koki', username: 'koki', role: 'KOKI', password: 'koki123456789' },
]

async function main() {
  for (const { nama, username, role, password } of accounts) {
    const passwordHash = await bcrypt.hash(password, 12)
    const user = await prisma.user.upsert({
      where: { username },
      update: { nama, role, passwordHash, aktif: true, gagalN: 0, terkunciSampai: null },
      create: { nama, username, role, passwordHash, aktif: true },
      select: { id: true, username: true, role: true },
    })
    console.log(user)
  }
  console.log('Inisialisasi ketiga akun berhasil.')
}

main()
  .catch((error) => {
    console.error('Gagal:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
