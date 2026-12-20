import db from './lib/prisma.js'
import { tags } from './modules/posts/tags.js'

// Add missing historical edges only. Lock the current page while checking post versions
// so an intervening edit never resurrects an obsolete hashtag.
async function backfill() {
  let after,
    scanned = 0,
    inserted = 0
  for (;;) {
    const page = await db.post.findMany({
      where: { isDeleted: false, content: { contains: '#' }, id: { gt: after } },
      orderBy: { id: 'asc' },
      take: 500,
      select: { id: true, content: true, version: true },
    })
    if (!page.length) break
    const links = page.flatMap(({ id, content, version }) =>
      tags(content).connectOrCreate.map(({ create }) => ({ id, version, name: create.name })),
    )
    if (links.length)
      inserted += await db.$transaction(async (tx) => {
        await tx.topic.createMany({
          data: [...new Set(links.map((x) => x.name))].sort().map((name) => ({ name })),
          skipDuplicates: true,
        })
        return tx.$executeRaw`WITH edges AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(links)}::jsonb) AS e(id uuid,version integer,name text)),
 current_posts AS (SELECT p.id,e.name FROM posts p JOIN edges e ON p.id=e.id AND p.version=e.version WHERE NOT p.is_deleted ORDER BY p.id FOR UPDATE OF p)
 INSERT INTO "_PostToTopic" ("A","B") SELECT p.id,t.id FROM current_posts p JOIN "Topic" t ON t.name=p.name ON CONFLICT DO NOTHING`
      })
    scanned += page.length
    after = page.at(-1).id
  }
  console.log(JSON.stringify({ scanned, inserted }))
}
backfill()
  .catch(() => {
    console.error('backfill_failed')
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
