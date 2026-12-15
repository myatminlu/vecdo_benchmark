package gateway

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func upstream(t *testing.T) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/internal/prices/acme/MUG" {
			_ = json.NewEncoder(w).Encode(Quote{SKU: "MUG", Tenant: "acme", AmountMinor: 1250, Currency: "USD"})
			return
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestQuote(t *testing.T) {
	g := New(upstream(t).URL)
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/quote?sku=MUG&tenant=acme", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	var q Quote
	if err := json.Unmarshal(rec.Body.Bytes(), &q); err != nil || q.AmountMinor != 1250 {
		t.Fatalf("bad body %q %v", rec.Body.String(), err)
	}
}

func TestQuoteNotFound(t *testing.T) {
	g := New(upstream(t).URL)
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/quote?sku=NOPE&tenant=acme", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status %d", rec.Code)
	}
}

func TestQuoteValidation(t *testing.T) {
	g := New("http://unused")
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/quote?sku=MUG", nil))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status %d", rec.Code)
	}
}
