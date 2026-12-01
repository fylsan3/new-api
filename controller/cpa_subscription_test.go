package controller

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCPAUsageCollectionCreationAndEditDefaults(t *testing.T) {
	user, _ := setupAccessTokenAudit(t)
	require.NoError(t, model.DB.AutoMigrate(&model.CpaInstance{}))
	oldSecret := common.CryptoSecret
	common.CryptoSecret = "fictional-test-secret"
	t.Cleanup(func() { common.CryptoSecret = oldSecret })
	router := gin.New()
	router.Use(func(c *gin.Context) { c.Set("id", user.Id); c.Set("role", common.RoleRootUser); c.Next() })
	router.POST("/instances", CreateCpaInstance)
	router.PUT("/instances/:id", UpdateCpaInstance)
	for _, tc := range []struct {
		name, extra string
		want        bool
	}{
		{"default", "", true}, {"explicit-off", `,"usage_collect_enabled":false`, false}, {"explicit-on", `,"usage_collect_enabled":true`, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, "/instances", strings.NewReader(`{"name":"`+tc.name+`","base_url":"http://127.0.0.1:8318","secret":"fictional"`+tc.extra+`}`))
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			var body struct {
				Success bool
				Data    model.CpaInstance
			}
			require.NoError(t, common.Unmarshal(response.Body.Bytes(), &body))
			require.True(t, body.Success, response.Body.String())
			assert.Equal(t, tc.want, body.Data.UsageCollectEnabled)
			saved, err := model.GetCpaInstance(body.Data.ID)
			require.NoError(t, err)
			assert.Equal(t, tc.want, saved.UsageCollectEnabled)
			request = httptest.NewRequest(http.MethodPut, "/instances/"+strconv.Itoa(saved.ID), strings.NewReader(`{"name":"renamed"}`))
			response = httptest.NewRecorder()
			router.ServeHTTP(response, request)
			require.NoError(t, common.Unmarshal(response.Body.Bytes(), &body))
			require.True(t, body.Success, response.Body.String())
			assert.Equal(t, tc.want, body.Data.UsageCollectEnabled, "editing must preserve the existing choice")
		})
	}
}
