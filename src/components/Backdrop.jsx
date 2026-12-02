import { usePath } from '../router.jsx'

// G1: three soft lights in the brand colours behind every page, so the glass has colour
// to blur. The app you are in leads (staff red, resident blue, crew amber); switching apps
// lets the lights change colour (M10).
export default function Backdrop() {
  const path = usePath()
  const app = path.startsWith('/resident') ? 'res' : path.startsWith('/crew') ? 'crew' : path.startsWith('/ops') ? 'staff' : 'all'
  return <div className="lightfield" data-app={app} aria-hidden="true"><i className="lf1" /><i className="lf2" /><i className="lf3" /></div>
}
