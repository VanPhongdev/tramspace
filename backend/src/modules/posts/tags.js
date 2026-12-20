export function topicNames(content) {
  const names = [
    ...new Set(
      Array.from(
        content
          .normalize()
          .toLowerCase()
          .matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{M}\p{N}_]{1,64})(?![\p{L}\p{M}\p{N}_])/gu),
        (m) => m[1],
      ),
    ),
  ]
  return names
}
export function tags(content) {
  return { connectOrCreate: topicNames(content).map((name) => ({ where: { name }, create: { name } })) }
}
