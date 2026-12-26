"""Only this packaged demonstration can run. Never import code from a connected repository."""

database = {"book": 100}
prices = {}


def read_price(product_id):
    if product_id not in prices:
        prices[product_id] = database[product_id]
    return prices[product_id]


def update_price(product_id, value):
    database[product_id] = value
    prices.pop(product_id, None)
