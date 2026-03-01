import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding database...')

  // -------------------------------------------------------------------------
  // Roles
  // -------------------------------------------------------------------------
  const roleUser = await prisma.role.upsert({
    where:  { name: 'user' },
    update: {},
    create: { name: 'user', description: 'Regular user' },
  })
  const roleAdmin = await prisma.role.upsert({
    where:  { name: 'admin' },
    update: {},
    create: { name: 'admin', description: 'Tournament administrator' },
  })
  const roleSuperuser = await prisma.role.upsert({
    where:  { name: 'superuser' },
    update: {},
    create: { name: 'superuser', description: 'Superuser with full access' },
  })

  console.log('✅ Roles created')

  // -------------------------------------------------------------------------
  // Users
  // -------------------------------------------------------------------------
  const admin = await prisma.user.upsert({
    where:  { email: 'admin@sport.local' },
    update: {},
    create: {
      email:        'admin@sport.local',
      passwordHash: '',
      fullName:     'Admin User',
      avatarUrl:    'https://api.dicebear.com/7.x/initials/svg?seed=Admin',
      rating:       0,
      status:       'active',
      roles:        { create: { roleId: roleAdmin.id } },
    },
  })

  const users = await Promise.all(
    [
      { email: 'ivan@sport.local',    fullName: 'Иван Петров',    rating: 1450 },
      { email: 'maria@sport.local',   fullName: 'Мария Сидорова', rating: 1380 },
      { email: 'alexei@sport.local',  fullName: 'Алексей Козлов', rating: 1520 },
      { email: 'olga@sport.local',    fullName: 'Ольга Новикова', rating: 1290 },
      { email: 'dmitry@sport.local',  fullName: 'Дмитрий Волков', rating: 1610 },
      { email: 'natasha@sport.local', fullName: 'Наташа Морозова',rating: 1175 },
      { email: 'sergei@sport.local',  fullName: 'Сергей Лебедев', rating: 1340 },
      { email: 'anna@sport.local',    fullName: 'Анна Федорова',  rating: 1420 },
    ].map((u) =>
      prisma.user.upsert({
        where:  { email: u.email },
        update: {},
        create: {
          email:        u.email,
          passwordHash: '',
          fullName:     u.fullName,
          avatarUrl:    `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(u.fullName)}`,
          rating:       u.rating,
          status:       'active',
          roles:        { create: { roleId: roleUser.id } },
        },
      })
    )
  )

  console.log(`✅ Users created: ${users.length} participants + 1 admin`)

  // -------------------------------------------------------------------------
  // Exercises
  // -------------------------------------------------------------------------
  const [pushups, pullups, squats] = await Promise.all([
    prisma.exercise.upsert({
      where:  { name: 'Отжимания' },
      update: {},
      create: { name: 'Отжимания', description: 'Классические отжимания от пола', rules: 'Грудь касается пола, руки полностью выпрямляются. Тело прямое.', isActive: true },
    }),
    prisma.exercise.upsert({
      where:  { name: 'Подтягивания' },
      update: {},
      create: { name: 'Подтягивания', description: 'Подтягивания на перекладине', rules: 'Подбородок выше перекладины, руки полностью выпрямляются внизу.', isActive: true },
    }),
    prisma.exercise.upsert({
      where:  { name: 'Приседания' },
      update: {},
      create: { name: 'Приседания', description: 'Приседания с собственным весом', rules: 'Бёдра параллельны полу, колени не выходят за носки.', isActive: true },
    }),
  ])

  console.log('✅ Exercises created')

  // -------------------------------------------------------------------------
  // Tournaments
  // -------------------------------------------------------------------------
  const now  = new Date()
  const past = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86400_000)
  const future = (days: number)  => new Date(now.getTime() + days  * 86400_000)

  // --- Tournament 1: FINISHED ---
  const t1 = await prisma.tournament.create({
    data: {
      title:             'Турнир по отжиманиям #1',
      description:       'Первый открытый турнир. Кто больше отожмётся?',
      exerciseId:        pushups.id,
      status:            'finished',
      scoringMethod:     'SUM',
      startAt:           past(10),
      endAt:             past(8),
      submissionOpenAt:  past(10),
      submissionCloseAt: past(8),
      finishedAt:        past(8),
      createdBy:         admin.id,
      teams: {
        create: [
          { name: 'Красные', ordinal: 0 },
          { name: 'Синие',   ordinal: 1 },
        ],
      },
    },
    include: { teams: true },
  })

  const [redTeam1, blueTeam1] = t1.teams.sort((a, b) => a.ordinal - b.ordinal)

  // Participants + Results for finished tournament
  const t1results: { userId: number; teamId: number; reps: number }[] = [
    { userId: users[0].id, teamId: redTeam1.id,  reps: 42 },
    { userId: users[1].id, teamId: blueTeam1.id, reps: 38 },
    { userId: users[2].id, teamId: redTeam1.id,  reps: 55 },
    { userId: users[3].id, teamId: blueTeam1.id, reps: 29 },
    { userId: users[4].id, teamId: redTeam1.id,  reps: 61 },
    { userId: users[5].id, teamId: blueTeam1.id, reps: 33 },
  ]

  for (const r of t1results) {
    const p = await prisma.participation.create({
      data: { tournamentId: t1.id, userId: r.userId, teamId: r.teamId },
    })
    await prisma.result.create({
      data: {
        tournamentId:    t1.id,
        participationId: p.id,
        userId:          r.userId,
        teamId:          r.teamId,
        repetitions:     r.reps,
        finalRepetitions:r.reps,
        videoProvider:   'youtube',
        videoExternalId: `vid_${r.userId}_t1`,
        videoUrl:        `https://youtube.com/watch?v=example_${r.userId}`,
        videoDurationSec:60,
        submittedAt:     past(9),
      },
    })
  }

  // Compute winner (SUM): red = 42+55+61=158, blue = 38+29+33=100
  await prisma.tournament.update({
    where: { id: t1.id },
    data:  { winnerTeamId: redTeam1.id },
  })

  // Achievements for t1
  const t1ResultsDb = await prisma.result.findMany({
    where: { tournamentId: t1.id },
    orderBy: { finalRepetitions: 'desc' },
  })
  const medals = ['GOLD', 'SILVER', 'BRONZE'] as const
  for (let i = 0; i < Math.min(3, t1ResultsDb.length); i++) {
    await prisma.achievement.upsert({
      where:  { userId_tournamentId_type: { userId: t1ResultsDb[i].userId, tournamentId: t1.id, type: medals[i] } },
      update: {},
      create: { userId: t1ResultsDb[i].userId, tournamentId: t1.id, type: medals[i] },
    })
  }
  const redWinners = t1ResultsDb.filter((r) => r.teamId === redTeam1.id)
  for (const r of redWinners) {
    await prisma.achievement.upsert({
      where:  { userId_tournamentId_type: { userId: r.userId, tournamentId: t1.id, type: 'TEAM_CUP' } },
      update: {},
      create: { userId: r.userId, tournamentId: t1.id, type: 'TEAM_CUP' },
    })
  }

  console.log('✅ Tournament #1 (finished) created')

  // --- Tournament 2: ACTIVE ---
  const t2 = await prisma.tournament.create({
    data: {
      title:             'Чемпионат по подтягиваниям',
      description:       'Кто лучше подтягивается — узнаем сейчас!',
      exerciseId:        pullups.id,
      status:            'active',
      scoringMethod:     'AVERAGE',
      startAt:           past(1),
      endAt:             future(2),
      submissionOpenAt:  past(1),
      submissionCloseAt: future(2),
      createdBy:         admin.id,
      teams: {
        create: [
          { name: 'Орлы',  ordinal: 0 },
          { name: 'Соколы', ordinal: 1 },
        ],
      },
    },
    include: { teams: true },
  })

  const [eagleTeam, falconTeam] = t2.teams.sort((a, b) => a.ordinal - b.ordinal)

  const t2participations: { userId: number; teamId: number; reps?: number }[] = [
    { userId: users[0].id, teamId: eagleTeam.id,  reps: 15 },
    { userId: users[2].id, teamId: eagleTeam.id,  reps: 20 },
    { userId: users[4].id, teamId: eagleTeam.id },          // no result yet
    { userId: users[1].id, teamId: falconTeam.id, reps: 12 },
    { userId: users[3].id, teamId: falconTeam.id, reps: 18 },
    { userId: users[6].id, teamId: falconTeam.id },         // no result yet
    { userId: users[7].id, teamId: eagleTeam.id  },         // no result yet
  ]

  for (const r of t2participations) {
    const p = await prisma.participation.create({
      data: { tournamentId: t2.id, userId: r.userId, teamId: r.teamId },
    })
    if (r.reps) {
      await prisma.result.create({
        data: {
          tournamentId:    t2.id,
          participationId: p.id,
          userId:          r.userId,
          teamId:          r.teamId,
          repetitions:     r.reps,
          finalRepetitions:r.reps,
          videoProvider:   'youtube',
          videoExternalId: `vid_${r.userId}_t2`,
          videoUrl:        `https://youtube.com/watch?v=example2_${r.userId}`,
          videoDurationSec:45,
          submittedAt:     past(0),
        },
      })
    }
  }

  console.log('✅ Tournament #2 (active) created')

  // --- Tournament 3: REGISTRATION OPEN ---
  const t3 = await prisma.tournament.create({
    data: {
      title:             'Турнир по приседаниям — Весна 2026',
      description:       'Весенний турнир! Регистрируйтесь, пока есть места.',
      exerciseId:        squats.id,
      status:            'registration_open',
      scoringMethod:     'SUM',
      startAt:           future(3),
      endAt:             future(5),
      submissionOpenAt:  future(3),
      submissionCloseAt: future(5),
      createdBy:         admin.id,
      teams: {
        create: [
          { name: 'Команда А', ordinal: 0 },
          { name: 'Команда Б', ordinal: 1 },
        ],
      },
    },
    include: { teams: true },
  })

  const [teamA, teamB] = t3.teams.sort((a, b) => a.ordinal - b.ordinal)

  // A few early registrations
  for (const [u, team] of [[users[5], teamA], [users[6], teamA], [users[7], teamB]] as const) {
    await prisma.participation.create({
      data: { tournamentId: t3.id, userId: u.id, teamId: team.id },
    })
  }

  console.log('✅ Tournament #3 (registration open) created')

  // --- Tournament 4: DRAFT ---
  await prisma.tournament.create({
    data: {
      title:             'Летний марафон отжиманий',
      description:       'Готовимся к лету! Черновик, скоро откроем регистрацию.',
      exerciseId:        pushups.id,
      status:            'draft',
      scoringMethod:     'SUM',
      startAt:           future(14),
      endAt:             future(16),
      submissionOpenAt:  future(14),
      submissionCloseAt: future(16),
      createdBy:         admin.id,
      teams: {
        create: [
          { name: 'Гром', ordinal: 0 },
          { name: 'Молния', ordinal: 1 },
        ],
      },
    },
  })

  console.log('✅ Tournament #4 (draft) created')

  // -------------------------------------------------------------------------
  // Votes on results from active tournament
  // -------------------------------------------------------------------------
  const t2Results = await prisma.result.findMany({ where: { tournamentId: t2.id } })

  // users[5] and users[6] vote on others' results
  for (const result of t2Results.slice(0, 2)) {
    if (result.userId !== users[5].id) {
      await prisma.vote.upsert({
        where:  { resultId_userId: { resultId: result.id, userId: users[5].id } },
        update: {},
        create: { resultId: result.id, userId: users[5].id, type: 'LIKE' },
      })
    }
  }

  // One dislike with report
  const targetResult = t2Results.find((r) => r.userId !== users[6].id)
  if (targetResult) {
    await prisma.vote.upsert({
      where:  { resultId_userId: { resultId: targetResult.id, userId: users[6].id } },
      update: {},
      create: { resultId: targetResult.id, userId: users[6].id, type: 'DISLIKE', reasonCode: 'FAKE_VIDEO', comment: 'Похоже на монтаж' },
    })
    await prisma.report.create({
      data: { resultId: targetResult.id, reporterId: users[6].id, reasonCode: 'FAKE_VIDEO', comment: 'Похоже на монтаж' },
    })
  }

  console.log('✅ Votes and reports created')

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  const counts = {
    users:         await prisma.user.count(),
    exercises:     await prisma.exercise.count(),
    tournaments:   await prisma.tournament.count(),
    participations:await prisma.participation.count(),
    results:       await prisma.result.count(),
    votes:         await prisma.vote.count(),
    reports:       await prisma.report.count(),
    achievements:  await prisma.achievement.count(),
  }

  console.log('\n📊 Database summary:')
  for (const [k, v] of Object.entries(counts)) {
    console.log(`   ${k.padEnd(16)}: ${v}`)
  }
  console.log('\n🎉 Seed complete!')
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
