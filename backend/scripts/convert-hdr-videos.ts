/**
 * Переводит в обычный цвет HDR-ролики, записанные до того, как это стал делать сервер, и меняет
 * видео в их постах в телеграм-группе.
 *
 * Зачем понадобился. Флагманы снимают в HDR, а сервер до 22.10.2026 хранил такой ролик как есть
 * (h264 High 10, HLG). Браузер переводит HDR в обычный цвет сам, Telegram — нет: подходы 275 и
 * 276 с Galaxy S25 Ultra вышли в группе блёклыми и засвеченными. Новые ролики переводит
 * `convertVideo` при записи, а этот скрипт — уже записанные.
 *
 * Что делает: находит подходы, чей ролик в HDR, и прогоняет его через `convertVideo` — тот же
 * код, что при записи. Готовый файл получает новое имя: прежнее браузеры держат в кеше месяц.
 * Пост в группе остаётся на месте, с реакциями и комментариями, — меняется только видео
 * (`replacePostVideo`).
 *
 * Прежний файл остаётся на диске, пока результат не проверят: чтобы вернуть ролик, поставьте его
 * адрес обратно в `video_url` — при применении адреса печатаются.
 *
 *   npx tsx --env-file=.env scripts/convert-hdr-videos.ts                # только показать
 *   npx tsx --env-file=.env scripts/convert-hdr-videos.ts --apply 276    # применить к подходу 276
 *   npx tsx --env-file=.env scripts/convert-hdr-videos.ts --apply        # применить ко всем
 */
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { convertVideo, getVideoUrl, isHdrVideo, receivingDir, videoFilePath } from '../src/services/video.service.js'
import { replacePostVideo } from '../src/services/telegram.service.js'

const prisma = new PrismaClient()

async function main() {
  const apply = process.argv.includes('--apply')
  const only  = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number)

  const sets = await prisma.workoutSet.findMany({
    where:   { mediaKind: 'video', deletedAt: null, videoDeletedAt: null, NOT: { videoUrl: '' } },
    select:  { id: true, userId: true, videoUrl: true, telegramMessageId: true },
    orderBy: { id: 'asc' },
  })
  const hdr: typeof sets = []
  for (const set of sets) {
    if (await isHdrVideo(videoFilePath(set.videoUrl.split('/').pop()!))) hdr.push(set)
  }
  console.log(`HDR: ${hdr.length} из ${sets.length} роликов`)

  for (const set of hdr) {
    const post = set.telegramMessageId ? `пост ${set.telegramMessageId}` : 'без поста'
    if (!apply || (only.length > 0 && !only.includes(set.id))) {
      console.log(`  подход ${set.id} (участник ${set.userId}, ${post}): ${set.videoUrl}`)
      continue
    }
    // convertVideo стирает входной файл, поэтому получает копию: прежний ролик остаётся на диске.
    const tmp = join(await receivingDir(), `tmp_hdr_${set.id}.mp4`)
    await copyFile(videoFilePath(set.videoUrl.split('/').pop()!), tmp)
    const saved = await convertVideo(tmp, set.id, 0)
    const url   = getVideoUrl(saved.fileName)
    await prisma.workoutSet.update({ where: { id: set.id }, data: { videoUrl: url } })
    console.log(`  подход ${set.id}: ${set.videoUrl} → ${url} (${saved.stats.ffmpegMs} мс)`)
    if (set.telegramMessageId) console.log(`    ${post}: ${await replacePostVideo(prisma, set.id)}`)
  }

  if (!apply) console.log('\nСухой прогон. Для применения добавьте --apply')
  await prisma.$disconnect()
}

main().catch(async (err) => {
  console.error(err)
  await prisma.$disconnect()
  process.exit(1)
})
