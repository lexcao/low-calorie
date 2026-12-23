import LowCalorie from '../page/LowCalorie.svelte'
import Day from '../page/Day.svelte'
import Week from '../page/Week.svelte'
import Plan from '../page/Plan.svelte'
import Weekly from '../page/Weekly.svelte'

const routes = {
  '/': LowCalorie,
  '/day': Day,
  '/week': Week,
  '/plan': Plan,
  '/weekly': Weekly
}

export default routes
