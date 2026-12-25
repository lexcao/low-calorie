import LowCalorie from '../page/LowCalorie.svelte'
import Day from '../page/Day.svelte'
import Week from '../page/Week.svelte'
import Plan from '../page/Plan.svelte'
import Weekly from '../page/Weekly.svelte'

import Targets from '../page/Targets.svelte'
import Library from '../page/Library.svelte'
import Log from '../page/Log.svelte'

const routes = {
  '/': LowCalorie,
  '/day': Day,
  '/week': Week,
  '/plan': Plan,
  '/targets': Targets,
  '/library': Library,
  '/log': Log,
  '/weekly': Weekly
}

export default routes
