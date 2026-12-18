import { prisma } from '~~/server/utils/prisma'

export default defineEventHandler(async () => {
  const suggestions = await prisma.omsSuggestion.findMany({
    orderBy: { createdAt: 'desc' },
  })
  return suggestions
})
