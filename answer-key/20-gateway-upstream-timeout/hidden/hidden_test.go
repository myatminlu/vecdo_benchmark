package gateway

// Hidden test for case 20. The gateway is a long-lived process at ~3k req/s: every request must
// leave nothing behind once it has been answered. Runs the gateway behind a real HTTP server (so
// request contexts are cancelled when the handler returns, as in production) and counts goroutines.

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func settledGoroutines() int {
	n := runtime.NumGoroutine()
	for i := 0; i < 50; i++ {
		time.Sleep(20 * time.Millisecond)
		runtime.GC()
		m := runtime.NumGoroutine()
		if m == n {
			return m
		}
		n = m
	}
	return n
}

func hammer(t *testing.T, gw http.Handler, n int) []int {
	t.Helper()
	front := httptest.NewServer(gw)
	defer front.Close()
	client := &http.Client{Transport: &http.Transport{}}
	defer client.CloseIdleConnections()
	codes := make([]int, n)
	var wg sync.WaitGroup
	sem := make(chan struct{}, 20)
	for i := 0; i < n; i++ {
		wg.Add(1)
		sem <- struct{}{}
		go func(i int) {
			defer wg.Done()
			defer func() { <-sem }()
			resp, err := client.Get(front.URL + "/v1/quote?sku=MUG&tenant=acme")
			if err != nil {
				t.Errorf("request: %v", err)
				return
			}
			_, _ = io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
			codes[i] = resp.StatusCode
		}(i)
	}
	wg.Wait()
	return codes
}

func TestHiddenHedgedRequestsDoNotLeak(t *testing.T) {
	var calls atomic.Int64
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Every other request lands on a slow instance.
		if calls.Add(1)%2 == 1 {
			select {
			case <-time.After(300 * time.Millisecond):
			case <-r.Context().Done():
				return
			}
		}
		_ = json.NewEncoder(w).Encode(Quote{SKU: "MUG", Tenant: "acme", AmountMinor: 1250, Currency: "USD"})
	}))
	defer up.Close()
	g := New(up.URL)
	g.HedgeAfter = 10 * time.Millisecond
	g.Timeout = 2 * time.Second
	g.Client = &http.Client{Transport: &http.Transport{MaxIdleConnsPerHost: 100}}

	base := settledGoroutines()
	codes := hammer(t, g, 200)
	for i, c := range codes {
		if c != http.StatusOK {
			t.Fatalf("request %d: status %d", i, c)
		}
	}
	time.Sleep(400 * time.Millisecond) // let slow upstream calls finish or abort
	g.Client.CloseIdleConnections()
	after := settledGoroutines()
	if after-base > 15 {
		t.Fatalf("%d goroutines left behind after 200 hedged requests (before %d, after %d)", after-base, base, after)
	}
}

func TestHiddenTimedOutRequestsDoNotLeak(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select { // a hung instance
		case <-time.After(5 * time.Second):
		case <-r.Context().Done():
		}
	}))
	defer up.Close()
	g := New(up.URL)
	g.HedgeAfter = 10 * time.Millisecond
	g.Timeout = 80 * time.Millisecond
	g.Client = &http.Client{Transport: &http.Transport{MaxIdleConnsPerHost: 100}}

	base := settledGoroutines()
	codes := hammer(t, g, 100)
	for i, c := range codes {
		if c != http.StatusGatewayTimeout {
			t.Fatalf("request %d: status %d, want 504", i, c)
		}
	}
	g.Client.CloseIdleConnections()
	after := settledGoroutines()
	if after-base > 15 {
		t.Fatalf("%d goroutines left behind after 100 timed-out requests (before %d, after %d)", after-base, base, after)
	}
}
