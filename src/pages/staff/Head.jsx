import { SubTabs } from '../../components/Shell.jsx'

// Page title, one line of context, the section's sub-pages, and at most a couple of secondary actions.
export default function Head({ title, sub, tabs, actions }) {
  return (
    <div className="pagehead stack">
      <div className="ph-row">
        <div className="ph-t"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
        {actions && <div className="actions">{actions}</div>}
      </div>
      {tabs && <SubTabs tabs={tabs} />}
    </div>
  )
}
