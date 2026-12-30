export const errorToString = (error: unknown): string | undefined => {
  if (error instanceof Error) {
    return error.message
  }

  return typeof error === "string" ? error : undefined
}
