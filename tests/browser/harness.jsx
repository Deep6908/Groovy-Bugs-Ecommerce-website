import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { FixtureIdentity } from './clerk';
import App from '../../src/App';
import '../../src/index.css';
function Harness() {
  const [role, setRole] = useState(() => sessionStorage.getItem('fixture-role') || 'guest');
  return <FixtureIdentity.Provider value={role}><aside aria-label="Test identities" style={{ position: 'relative', zIndex: 100 }}>
    {['guest', 'customer', 'other', 'admin'].map(value => <button key={value} onClick={() => { sessionStorage.setItem('fixture-role', value); setRole(value); }}>Test identity {value}</button>)}
  </aside><App /></FixtureIdentity.Provider>;
}
ReactDOM.createRoot(document.getElementById('root')).render(<Harness />);
