// Package gateway is the edge service in front of the pricing upstream.
// It serves GET /v1/quote?sku=...&tenant=... to the storefronts (about 3k req/s at peak).
package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
)

type Quote struct {
	SKU         string `json:"sku"`
	Tenant      string `json:"tenant"`
	AmountMinor int64  `json:"amount_minor"`
	Currency    string `json:"currency"`
}

var ErrNotFound = errors.New("quote not found")

type Gateway struct {
	// Upstream is the base URL of the pricing service, e.g. http://pricing.internal:8080.
	Upstream string
	Client   *http.Client
}

func New(upstream string) *Gateway {
	return &Gateway{Upstream: upstream, Client: &http.Client{Transport: http.DefaultTransport}}
}

func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/v1/quote" || r.Method != http.MethodGet {
		http.NotFound(w, r)
		return
	}
	sku, tenant := r.URL.Query().Get("sku"), r.URL.Query().Get("tenant")
	if sku == "" || tenant == "" {
		http.Error(w, "sku and tenant are required", http.StatusBadRequest)
		return
	}
	q, err := g.fetchQuote(r.Context(), tenant, sku)
	switch {
	case errors.Is(err, ErrNotFound):
		http.Error(w, "not found", http.StatusNotFound)
	case err != nil:
		http.Error(w, "upstream error", http.StatusBadGateway)
	default:
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(q)
	}
}

func (g *Gateway) fetchQuote(ctx context.Context, tenant, sku string) (Quote, error) {
	u := fmt.Sprintf("%s/internal/prices/%s/%s", g.Upstream, url.PathEscape(tenant), url.PathEscape(sku))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return Quote{}, err
	}
	resp, err := g.Client.Do(req)
	if err != nil {
		return Quote{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return Quote{}, ErrNotFound
	}
	if resp.StatusCode != http.StatusOK {
		return Quote{}, fmt.Errorf("upstream status %d", resp.StatusCode)
	}
	var q Quote
	if err := json.NewDecoder(resp.Body).Decode(&q); err != nil {
		return Quote{}, err
	}
	return q, nil
}
