/** Tell the customer's open order page that their return or refund moved on. */
module.exports = (req, orderId, label) => {
    req.app?.get('socketio')?.to(`order:${orderId}`).emit('returnStatusUpdate', { orderId, label });
};
