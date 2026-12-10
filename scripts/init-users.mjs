
import bcrypt from 'bcryptjs'
import { prisma } from '../src/prisma.ts'

const accounts = [
  { id: 1, nama: 'Budi', username: 'budi', role: 'STAFF' },
  { id: 2, nama: 'Sari', username: 'sari', role: 'STAFF' },
  { id: 3, nama: 'Bos', username: 'bos', role: 'BOSS' },
]

function askPassword(label) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin
    let password = ''

    if (!stdin.isTTY) {
      reject(new Error('Jalankan script langsung dari terminal interaktif.'))
      return
    }

    process.stdout.write(label)
    stdin.setRawMode(true)
    stdin.resume()

    function onData(data) {
      for (const char of data.toString()) {
        if (char === '\u0003') {
          stdin.setRawMode(false)
          stdin.removeListener('data', onData)
          reject(new Error('Proses dibatalkan.'))
          return
        }

        if (char === '\r' || char === '\n') {
          stdin.setRawMode(false)
          stdin.removeListener('data', onData)
          process.stdout.write('\n')
          resolve(password)
          return
        }

        if (char === '\u007f' || char === '\b') {
          password = password.slice(0, -1)
          continue
        }

        if (char >= ' ') {
          password += char
          process.stdout.write('*')
        }
      }
    }

    stdin.on('data', onData)
  })
}

async function main() {
  const prepared = []

  for (const account of accounts) {
    const user = await prisma.user.findUnique({
      where: { id: account.id },
    })

    if (
      !user ||
      user.nama !== account.nama ||
      user.role !== account.role ||
      !user.aktif
    ) {
      throw new Error(`Data akun ${account.nama} tidak sesuai. Tidak ada perubahan.`)
    }

    const password = await askPassword(
      `Password baru untuk ${account.username}: `
    )
    const confirmation = await askPassword(
      `Ulangi password ${account.username}: `
    )

    if (password.length < 3) {
      throw new Error('Password minimal 3 karakter. Tidak ada perubahan.')
    }

    if (password !== confirmation) {
      throw new Error('Password tidak cocok. Tidak ada perubahan.')
    }

    prepared.push({
      ...account,
      passwordHash: await bcrypt.hash(password, 3),
    })
  }

  await prisma.$transaction(
    prepared.map(({ id, username, passwordHash }) =>
      prisma.user.update({
        where: { id },
        data: {
          username,
          passwordHash,
          gagalN: 0,
          terkunciSampai: null,
        },
      })
    )
  )

  console.log('\nInisialisasi ketiga akun berhasil.')
}

main()
  .catch((error) => {
    console.error('\nGagal:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
