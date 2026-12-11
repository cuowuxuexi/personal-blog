import { loadTopics } from './topics.mjs'

export default {
  watch: ['../专题/topics.json'],
  load() {
    return loadTopics()
  },
}
