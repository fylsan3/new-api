package service

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/bytedance/gopkg/util/gopool"
)

// Background credential sync (user decision 2026-11-06): every 5 seconds
// New API reads each CPA's credential list (GET /credentials) so the card
// success / failed counts and status stay fresh. That list is served from
// CPA memory and never reaches Anthropic, so it adds no upstream traffic.
// Container quota / plan observations already held by CPA are imported here.
// This polling does not trigger upstream profile or usage requests.
//
// Safety rules:
//   - update / add only, never prune: a partial list (CPA restarting) must not
//     delete cards. Pruning stays with the manual "Refresh all".
//   - write a snapshot only when its credential actually changed.
//   - an account whose lock is held (a refresh in flight) is skipped this
//     round instead of waiting for it.
//   - each CPA read uses the management timeout; time.Ticker drops ticks while a round
//     is still running, so slow rounds are skipped, never queued.
const (
	cpaCredentialSyncInterval = 5 * time.Second
	cpaCredentialSyncTimeout  = cpaRequestTimeout
)

var cpaCredentialSyncOnce sync.Once

func startCpaCredentialSync() {
	cpaCredentialSyncOnce.Do(func() {
		gopool.Go(func() {
			ticker := time.NewTicker(cpaCredentialSyncInterval)
			defer ticker.Stop()
			for range ticker.C {
				runCpaCredentialSync()
			}
		})
	})
}

func runCpaCredentialSync() {
	if cpaRefreshAllBusy.Load() {
		// Refresh-all already syncs (and prunes) the whole list.
		return
	}
	instances, err := model.ListCpaInstances()
	if err != nil {
		return
	}
	for i := range instances {
		ctx, cancel := context.WithTimeout(context.Background(), cpaCredentialSyncTimeout)
		if err := syncCpaCredentialsNoPrune(ctx, &instances[i]); err != nil {
			logCpaCredentialSyncError(instances[i].ID, err)
		} else {
			cpaCredentialSyncErrLogged.Delete(instances[i].ID)
		}
		cancel()
	}
}

// cpaCredentialSyncErrLogged keeps a 5s loop from flooding the log while a
// CPA is down: one line when it starts failing, one per error change.
var cpaCredentialSyncErrLogged sync.Map // instanceID -> last error text

func logCpaCredentialSyncError(instanceID int, err error) {
	text := err.Error()
	if last, ok := cpaCredentialSyncErrLogged.Load(instanceID); ok && last.(string) == text {
		return
	}
	cpaCredentialSyncErrLogged.Store(instanceID, text)
	common.SysLog(fmt.Sprintf("cpa credential sync instance %d failed: %v", instanceID, err))
}

// syncCpaCredentialsNoPrune updates cached credentials of one CPA without
// deleting accounts missing from the list.
func syncCpaCredentialsNoPrune(ctx context.Context, instance *model.CpaInstance) (resultErr error) {
	defer func() { noteCpaCredentialSync(instance.ID, resultErr) }()
	client, err := newCpaClient(instance)
	if err != nil {
		return err
	}
	files, err := client.listCredentials(ctx)
	if err != nil {
		return err
	}
	for _, raw := range files {
		cred := filterCredential(raw)
		name := credentialString(cred, "name")
		if name == "" {
			continue
		}
		unlock, ok := tryLockAccount(instance.ID, name)
		if !ok {
			continue
		}
		err = updateCachedCredential(instance.ID, name, cred)
		unlock()
		if err != nil {
			return err
		}
	}
	return nil
}

// updateCachedCredential saves the credential only when it differs from the
// cached one. The caller holds the account lock.
func updateCachedCredential(instanceID int, name string, cred map[string]any) error {
	snap, err := loadSnapshot(instanceID, name)
	if err != nil {
		return err
	}
	isClaude := isClaudeCredential(cred)
	if snap.Credential != nil && snap.IsClaude == isClaude && sameCredential(snap.Credential, cred) {
		return nil
	}
	snap.Credential = cred
	applyContainerObservation(snap)
	snap.CredentialSyncedAt = common.GetTimestamp()
	snap.IsClaude = isClaude
	return saveSnapshot(snap)
}

// In-memory sync health is separate from saved credential contents. Unchanged
// successful polls do not rewrite account cache rows, and failures remain visible.
type CpaCredentialSyncStatus struct {
	AttemptedAt int64  `json:"attempted_at"`
	SucceededAt int64  `json:"succeeded_at"`
	Error       string `json:"error,omitempty"`
}

var cpaCredentialSyncHealth sync.Map

func GetCpaCredentialSyncStatus(id int) CpaCredentialSyncStatus {
	if value, ok := cpaCredentialSyncHealth.Load(id); ok {
		return value.(CpaCredentialSyncStatus)
	}
	return CpaCredentialSyncStatus{}
}
func noteCpaCredentialSync(id int, err error) {
	state := GetCpaCredentialSyncStatus(id)
	state.AttemptedAt = common.GetTimestamp()
	state.Error = ""
	if err != nil {
		state.Error = truncateText(err.Error(), 300)
	} else {
		state.SucceededAt = state.AttemptedAt
	}
	cpaCredentialSyncHealth.Store(id, state)
}

// sameCredential compares by JSON encoding (map keys are sorted), which also
// normalises numbers decoded from the cache vs. from CPA.
func sameCredential(a, b map[string]any) bool {
	left, errA := common.Marshal(a)
	right, errB := common.Marshal(b)
	return errA == nil && errB == nil && string(left) == string(right)
}

func tryLockAccount(instanceID int, name string) (func(), bool) {
	v, _ := cpaAccountLocks.LoadOrStore(accountKey(instanceID, name), &sync.Mutex{})
	mu := v.(*sync.Mutex)
	if !mu.TryLock() {
		return nil, false
	}
	return mu.Unlock, true
}
