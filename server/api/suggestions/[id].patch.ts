import { prisma } from '~~/server/utils/prisma'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Suggestion ID is required' })
  }

  const body = await readBody<{ status?: string }>(event)
  const status = body?.status

  if (status !== 'PENDING' && status !== 'IMPLEMENTED') {
    throw createError({ statusCode: 400, statusMessage: 'Status must be PENDING or IMPLEMENTED' })
  }

  const updated = await prisma.omsSuggestion.update({
    where: { id },
    data: { status },
  })

  return updated
})
