const { ipcRenderer } = require('electron')
ipcRenderer.on('reroll:paint', (_, { message, comparison }) => {
  document.getElementById('log').textContent = '[INFO] ' + message
  for (const id of ['before', 'change', 'after']) document.getElementById(id).textContent = comparison?.[id] || ''
  const change = document.getElementById('change')
  change.style.color = ['#ff7379', '#c1cbd5', '#52edaa'][(comparison?.direction || 0) + 1]
  if (comparison?.levelNote) {
    const note = document.createElement('small')
    note.textContent = comparison.levelNote
    change.append(note)
  }
})
