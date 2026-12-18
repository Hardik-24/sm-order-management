import { prisma } from '~~/server/utils/prisma'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Suggestion ID is required' })
  }

  await prisma.omsSuggestion.delete({
    where: { id },
  })

  return { success: true, id }
})
