import { $, emit } from './core.js'
const modal = $('#modal'),
  content = $('#modalbody')
function showDialog(title, html) {
  emit('pause')
  $('.modalbar h2').textContent = title
  content.innerHTML = html
  if (!modal.open) modal.showModal()
  content.scrollTop = 0
}
$('#close').onclick = () => modal.close()
modal.addEventListener('click', (e) => {
  if (
    e.target === modal &&
    (e.clientX < modal.getBoundingClientRect().left ||
      e.clientX > modal.getBoundingClientRect().right ||
      e.clientY < modal.getBoundingClientRect().top ||
      e.clientY > modal.getBoundingClientRect().bottom)
  )
    modal.close()
})

export { modal, showDialog, content }
