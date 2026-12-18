import { prisma } from '~~/server/utils/prisma'

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    content?: string
    createdById?: string | null
    createdByName?: string | null
  }>(event)

  const content = body?.content?.trim()
  if (!content) {
    throw createError({ statusCode: 400, statusMessage: 'Suggestion content is required' })
  }

  const suggestion = await prisma.omsSuggestion.create({
    data: {
      content,
      status: 'PENDING',
      createdById: body?.createdById ?? null,
      createdByName: body?.createdByName?.trim() || 'Team Member',
    },
  })

  return suggestion
})
