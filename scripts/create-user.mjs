import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import readline from 'node:readline/promises'
import { stdin, stdout } from 'node:process'

const prisma = new PrismaClient()
const rl = readline.createInterface({ input: stdin, output: stdout })

const allowedRoles = ['KOKI', 'LOGISTIK', 'MANAJEMEN']

try {
  const nama = (await rl.question('Nama pengguna: ')).trim()
  const username = (await rl.question('Username: ')).trim().toLowerCase()
  const role = (await rl.question('Role (KOKI/LOGISTIK/MANAJEMEN): '))
    .trim()
    .toUpperCase()

  const password = process.env.USER_PASSWORD

  if (!nama) throw new Error('Nama wajib diisi.')
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new Error('Username harus 3-32 karakter: huruf kecil, angka, titik, _ atau -.')
  }
  if (!allowedRoles.includes(role)) {
    throw new Error('Role tidak valid.')
  }
  if (!password || password.length < 12) {
    throw new Error('Password wajib tersedia dan minimal 12 karakter.')
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Password terlalu panjang untuk bcrypt (maksimal 72 byte).')
  }

  const passwordHash = await bcrypt.hash(password, 12)

  const user = await prisma.user.create({
    data: {
      nama,
      username,
      passwordHash,
      role,
    },
    select: {
      id: true,
      nama: true,
      username: true,
      role: true,
      aktif: true,
    },
  })

  console.log('\nAkun berhasil dibuat:')
  console.table([user])
} catch (error) {
  if (error?.code === 'P2002') {
    console.error('Gagal: username tersebut sudah digunakan.')
  } else {
    console.error('Gagal membuat akun:', error.message)
  }
  process.exitCode = 1
} finally {
  rl.close()
  await prisma.$disconnect()
}
