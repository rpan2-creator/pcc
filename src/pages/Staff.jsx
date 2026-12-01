// The staff console: one platform, the same six sections for everyone.
import Shell from '../components/Shell.jsx'
import Inbox from './staff/Inbox.jsx'
import Requests from './staff/Requests.jsx'
import Crews from './staff/Crews.jsx'
import Insights from './staff/Insights.jsx'
import Agent from './staff/Agent.jsx'
import Settings from './staff/Settings.jsx'
import RequestDetail from './RequestDetail.jsx'

export default function Staff({ sub, id }) {
  let page, loop = false
  if (sub === 'requests' && id) { page = <RequestDetail id={id} />; loop = true }
  else if (sub === 'requests') page = <Requests />
  else if (sub === 'crews') page = <Crews sub={id} />
  else if (sub === 'insights') page = <Insights sub={id} />
  else if (sub === 'agent') page = <Agent sub={id} />
  else if (sub === 'settings') page = <Settings sub={id} />
  else page = <Inbox />
  return <Shell loop={loop}>{page}</Shell>
}
