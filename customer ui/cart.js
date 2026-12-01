import { renderLayout } from './layout.js'
import { getItems, setQty, cartSubtotal } from './cart-store.js'
import { esc, formatPrice } from './format.js'

renderLayout()

const root = document.getElementById('cart-root')

function render() {
  const items = getItems()
  if (!items.length) {
    root.innerHTML = '<h1>Your cart</h1><p class="cart-note">Your cart is empty. <a href="shop.html">Browse the collection</a></p>'
    return
  }
  root.innerHTML = `
    <h1>Your cart</h1>
    <ul class="cart-list">
      ${items.map((i) => `
        <li class="cart-row">
          <div><p class="cart-name">${esc(i.name)}</p><p class="cart-size">Size ${esc(i.size)}</p></div>
          <label class="cart-qty">Qty <input type="number" min="0" max="10" value="${i.qty}" data-id="${i.variant_id}"></label>
          <p class="ink">${formatPrice(i.price * i.qty)}</p>
        </li>`).join('')}
    </ul>
    <p class="cart-total"><span>Subtotal</span><span>${formatPrice(cartSubtotal())}</span></p>
    <p class="cart-note">Shipping is free. Checkout comes next.</p>`
}

root.addEventListener('change', (e) => {
  if (!e.target.matches('input[data-id]')) return
  setQty(Number(e.target.dataset.id), Number(e.target.value))
  render()
})

render()
