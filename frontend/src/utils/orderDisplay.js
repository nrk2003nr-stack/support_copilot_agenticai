export function normalizeOrdersWithDisplayIds(orders = []) {
  return [...orders]
    .sort((a, b) => {
      const aId = Number(a.order_id || a.id || 0)
      const bId = Number(b.order_id || b.id || 0)
      return aId - bId
    })
    .map((order, index) => ({
      ...order,
      real_order_id: order.order_id || order.id,
      display_order_id: index + 1,
    }))
}

export function getOrderDisplayId(order) {
  return order?.display_order_id || order?.order_number || order?.order_id || order?.id
}

export function getOrderRealId(order) {
  return order?.real_order_id || order?.order_id || order?.id
}